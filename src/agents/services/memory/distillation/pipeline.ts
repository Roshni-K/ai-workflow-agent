/**
 * Distillation Pipeline
 *
 * Plain async function pipeline (NOT LangGraph subgraph).
 * Triggered after a successful coding session completes.
 *
 * Flow: distillEpisode -> storeEpisode -> extractFacts -> storeFactCandidates
 *       -> (if bug_fix) extractGuardrail + storeGuardrail -> checkPattern
 */

import { createVertexAIEmbeddings } from '@/agents/utils/vertex-embeddings';
import { MemoryRepository } from '../db/repository';
import { extractTags } from '../tag-extractor';
import { distillEpisode } from './distill-episode';
import { extractFacts } from './extract-facts';
import { storeFactCandidates } from './store-fact-candidates';
import { extractGuardrail } from './extract-guardrail';
import { checkPattern } from './check-pattern';
import type { MemoryArtifact } from '../types';

const EMBEDDING_MODEL = process.env.VERTEX_EMBEDDING_MODEL || 'text-embedding-005';

export interface DistillationContext {
  /** Summary of the session: intent query, plan, PR info, files changed */
  sessionSummary: string;
  sessionId: string;
  userId?: string;
  repoId?: string;
  orgId: string;
}

export interface DistillationResult {
  episodeId?: string;
  guardrailId?: string;
  factCandidatesCreated: number;
  patternCandidateId?: string;
  skipped: boolean;
  error?: string;
}

export async function runDistillation(
  repo: MemoryRepository,
  ctx: DistillationContext,
): Promise<DistillationResult> {
  const result: DistillationResult = { factCandidatesCreated: 0, skipped: false };

  try {
    // Step 1: Distill episode via LLM
    const { draft, shouldStore, shouldExtractGuardrail, shouldExtractFacts } =
      await distillEpisode(ctx.sessionSummary);

    if (!shouldStore) {
      console.log('[Distill] Episode below threshold, skipping storage');
      result.skipped = true;
      return result;
    }

    // Step 2: Store episode artifact
    const episode = await repo.createArtifact({
      type: 'episodic',
      scope: 'repo',
      orgId: ctx.orgId,
      repoId: ctx.repoId,
      ownerUserId: ctx.userId,
      title: draft.summary.slice(0, 100),
      content: JSON.stringify({
        sessionType: draft.sessionType,
        summary: draft.summary,
        context: draft.context,
        actions: draft.actions,
        outcome: draft.outcome,
        filesInvolved: draft.filesInvolved,
        learnings: draft.learnings,
      }),
      tags: extractTags(draft.summary + ' ' + draft.tags.join(' '), draft.tags),
      confidence: draft.confidence,
      source: 'auto',
    });
    result.episodeId = episode.id;
    await repo.logEvent('episode_created', { artifactId: episode.id, sessionId: ctx.sessionId });
    console.log(`[Distill] Episode stored: ${episode.id}`);

    // Step 2b: Generate embedding for episode (async, non-blocking on failure)
    await generateEmbedding(repo, episode);

    // Step 3: Extract and store fact candidates
    if (shouldExtractFacts) {
      const facts = extractFacts(draft);
      if (facts.length > 0) {
        const candidates = await storeFactCandidates(repo, facts, ctx.sessionId, {
          repoId: ctx.repoId,
          orgId: ctx.orgId,
        });
        result.factCandidatesCreated = candidates.length;
      }
    }

    // Step 4: Extract and store guardrail (bug_fix only)
    if (shouldExtractGuardrail) {
      const guardrailDraft = extractGuardrail(draft);
      if (guardrailDraft) {
        const guardrail = await storeGuardrailArtifact(repo, guardrailDraft, episode, ctx);
        result.guardrailId = guardrail.id;
      }
    }

    // Step 5: Check for pattern emergence
    const candidate = await checkPattern(repo, episode);
    if (candidate) {
      result.patternCandidateId = candidate.id;
    }

    return result;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error('[Distill] Pipeline error:', msg);
    result.error = msg;
    return result;
  }
}

async function storeGuardrailArtifact(
  repo: MemoryRepository,
  draft: { rule: string; reason: string; tags: string[] },
  episode: MemoryArtifact,
  ctx: DistillationContext,
): Promise<MemoryArtifact> {
  const artifact = await repo.createArtifact({
    type: 'guardrail',
    scope: 'repo',
    orgId: ctx.orgId,
    repoId: ctx.repoId,
    title: draft.rule.slice(0, 100),
    content: JSON.stringify({ rule: draft.rule, reason: draft.reason }),
    tags: extractTags(draft.rule, draft.tags),
    derivedFrom: [episode.id],
    confidence: 0.9,
    validated: true,
    source: 'auto',
  });

  await repo.logEvent('guardrail_created', { artifactId: artifact.id, derivedFrom: episode.id });
  console.log(`[Distill] Guardrail stored: ${artifact.id}`);

  // Generate embedding for guardrail
  await generateEmbedding(repo, artifact);

  return artifact;
}

async function generateEmbedding(repo: MemoryRepository, artifact: MemoryArtifact): Promise<void> {
  try {
    const text = `${artifact.title} ${artifact.content}`.slice(0, 2000);
    const embeddings = createVertexAIEmbeddings({ model: EMBEDDING_MODEL });
    const embedding = await embeddings.embedQuery(text);
    await repo.updateArtifact(artifact.id, { embedding });
    console.log(`[Distill] Embedding generated for ${artifact.id} (${embedding.length} dims)`);
  } catch (error) {
    console.warn(`[Distill] Embedding generation failed for ${artifact.id}:`, error);
  }
}
