/**
 * Memory Retriever: embedding-based retrieval with metadata multipliers.
 *
 * Single pgvector findSimilar() call → re-rank with:
 *   score = cosineSimilarity × statusMult × recencyFactor × successBoost
 *
 * Falls back to listArtifacts() scored by metadata-only when embedding unavailable.
 */

import { createVertexAIEmbeddings } from '@/agents/utils/vertex-embeddings';
import type { VertexAIEmbeddings } from '@langchain/google-vertexai';
import { MemoryRepository } from './db/repository';
import { createSimilarityProvider, type SimilarityProvider } from './similarity';
import { DECAY_RULES } from './decay/config';
import { getLastActivityDate } from './decay/health';
import type { MemoryArtifact, ScoredArtifact, RetrievalContext } from './types';

const EMBEDDING_MODEL = process.env.VERTEX_EMBEDDING_MODEL || 'text-embedding-005';
const FETCH_LIMIT = 50;
const DEFAULT_LIMIT = 5;

/** Minimum final score to include a memory in results. Filters out low-relevance noise. */
const MIN_SCORE_THRESHOLD = 0.45;

// Lazy singleton — avoids repeated auth handshake per request
let embeddingModel: VertexAIEmbeddings | null = null;
function getEmbeddingModel(): VertexAIEmbeddings {
  if (!embeddingModel) {
    embeddingModel = createVertexAIEmbeddings({ model: EMBEDDING_MODEL });
  }
  return embeddingModel;
}

const STATUS_MULT: Record<string, number> = {
  active: 1.0,
  deprecated: 0.2,
  archived: 0.05,
};

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/**
 * Generate an embedding for a query string.
 * Returns undefined on failure (graceful degradation).
 */
export async function embedQuery(query: string): Promise<number[] | undefined> {
  try {
    return await getEmbeddingModel().embedQuery(query);
  } catch {
    console.warn('[Memory] Query embedding generation failed, falling back to metadata-only');
    return undefined;
  }
}

export async function retrieveMemories(
  repo: MemoryRepository,
  query: string,
  context: RetrievalContext,
  options?: {
    queryEmbedding?: number[];
    similarityProvider?: SimilarityProvider;
  }
): Promise<ScoredArtifact[]> {
  const limit = context.limit ?? DEFAULT_LIMIT;
  const queryEmbedding = options?.queryEmbedding;

  if (queryEmbedding?.length) {
    return embeddingPath(repo, queryEmbedding, context, limit, options?.similarityProvider);
  }

  // Fallback: no embedding available
  console.warn('[Memory] No query embedding — using metadata-only scoring');
  return fallbackPath(repo, context, limit);
}

async function embeddingPath(
  repo: MemoryRepository,
  queryEmbedding: number[],
  context: RetrievalContext,
  limit: number,
  similarityProvider?: SimilarityProvider
): Promise<ScoredArtifact[]> {
  const similarity = similarityProvider ?? createSimilarityProvider(repo);

  // Exclude archived memories at the query level — no point fetching and scoring them
  const filters: Record<string, unknown> = { status: 'active' };
  if (context.orgId) filters.orgId = context.orgId;
  if (context.repoId) filters.repoId = context.repoId;

  // If caller specified types, fetch each type and merge.
  // Otherwise, fetch all at once.
  let results: Array<{ artifact: MemoryArtifact; similarity: number }>;
  const types = context.types;

  if (types && types.length > 0) {
    const perType = await Promise.all(
      types.map((type) => similarity.findSimilar(queryEmbedding, { ...filters, type }, FETCH_LIMIT))
    );
    results = perType.flat();
  } else {
    results = await similarity.findSimilar(queryEmbedding, filters, FETCH_LIMIT);
  }

  // Score each result
  const scored: ScoredArtifact[] = results.map(({ artifact, similarity: cosine }) => {
    const { score, reasons } = applyMultipliers(artifact, cosine);
    return { artifact, score, reasons };
  });

  // Deduplicate, sort, filter by minimum quality, limit
  const deduped = deduplicateByArtifactId(scored);
  deduped.sort((a, b) => b.score - a.score);
  const filtered = deduped.filter((s) => s.score >= MIN_SCORE_THRESHOLD);
  return filtered.slice(0, limit);
}

async function fallbackPath(
  repo: MemoryRepository,
  context: RetrievalContext,
  limit: number
): Promise<ScoredArtifact[]> {
  const filters: Record<string, unknown> = {
    status: 'active' as const,
    limit: FETCH_LIMIT,
  };
  if (context.orgId) filters.orgId = context.orgId;
  if (context.repoId) filters.repoId = context.repoId;

  let artifacts: MemoryArtifact[];
  const types = context.types;

  if (types && types.length > 0) {
    const perType = await Promise.all(
      types.map((type) =>
        repo.listArtifacts({ ...filters, type } as Parameters<typeof repo.listArtifacts>[0])
      )
    );
    artifacts = perType.flat();
  } else {
    artifacts = await repo.listArtifacts(filters as Parameters<typeof repo.listArtifacts>[0]);
  }

  // Score with metadata only (cosine = 1.0 baseline)
  const scored: ScoredArtifact[] = artifacts.map((artifact) => {
    const { score, reasons } = applyMultipliers(artifact, 1.0);
    reasons.unshift('fallback(no-embedding)');
    return { artifact, score, reasons };
  });

  scored.sort((a, b) => b.score - a.score);
  const filtered = scored.filter((s) => s.score >= MIN_SCORE_THRESHOLD);
  return filtered.slice(0, limit);
}

function applyMultipliers(
  artifact: MemoryArtifact,
  cosine: number
): { score: number; reasons: string[] } {
  const reasons: string[] = [];

  // Weighted additive scoring: prioritize semantic relevance (cosine), then quality/usefulness

  // 1. Cosine similarity (70%) — PRIMARY SIGNAL for relevance
  reasons.push(`cosine(${cosine.toFixed(3)})`);

  // 2. Source + Confidence (10%) — quality of extraction
  const sourceWeight = artifact.source === 'admin' ? 1.0 : 0.7;
  const qualityScore = sourceWeight * artifact.confidence;
  reasons.push(
    `source:${artifact.source}×conf(${artifact.confidence.toFixed(2)})=${qualityScore.toFixed(2)}`
  );

  // 3. Success boost (10%) — proven usefulness (max at 5 uses)
  const successBoost = Math.min(1, artifact.successCount / 5);
  if (artifact.successCount > 0) {
    reasons.push(`success(${artifact.successCount} uses)=${successBoost.toFixed(2)}`);
  }

  // 4. Status multiplier (5%) — lifecycle stage
  const statusMult = STATUS_MULT[artifact.status] ?? 0.05;
  reasons.push(`status:${artifact.status}(${statusMult})`);

  // 5. Recency factor (5%) — exponential decay using type-specific half-life
  const halfLife = DECAY_RULES[artifact.type]?.deprecateAfterDays ?? 365;
  const lastActivity = getLastActivityDate(artifact);
  const daysSince = Math.max(0, (Date.now() - new Date(lastActivity).getTime()) / MS_PER_DAY);
  const recencyFactor = Math.pow(0.5, daysSince / halfLife);
  reasons.push(`recency(${Math.round(daysSince)}d)=${recencyFactor.toFixed(2)}`);

  const score =
    0.7 * cosine +
    0.1 * qualityScore +
    0.1 * successBoost +
    0.05 * statusMult +
    0.05 * recencyFactor;

  return { score, reasons };
}

function deduplicateByArtifactId(scored: ScoredArtifact[]): ScoredArtifact[] {
  const seen = new Set<string>();
  return scored.filter((s) => {
    if (seen.has(s.artifact.id)) return false;
    seen.add(s.artifact.id);
    return true;
  });
}
