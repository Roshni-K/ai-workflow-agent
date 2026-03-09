/**
 * Check if a newly stored episode forms a pattern with existing episodes.
 * Uses embedding-based cosine similarity (via pgvector findSimilar) instead of hash signatures.
 */

import { MemoryRepository } from '../db/repository';
import { createSimilarityProvider } from '../similarity';
import type { MemoryArtifact, PatternCandidate } from '../types';

const PATTERN_THRESHOLD = 2;
const SIMILARITY_THRESHOLD = 0.70;
const CANDIDATE_FETCH_LIMIT = 20;

export async function checkPattern(
  repo: MemoryRepository,
  episode: MemoryArtifact,
): Promise<PatternCandidate | null> {
  // If episode has no embedding, skip (will retry next session)
  if (!episode.embedding?.length) {
    console.log(`[Distill] Skipping pattern check — no embedding for ${episode.id}`);
    return null;
  }

  const similarity = createSimilarityProvider(repo);

  // Find similar episodic artifacts in the same repo
  const results = await similarity.findSimilar(
    episode.embedding,
    { type: 'episodic', repoId: episode.repoId, status: 'active' },
    CANDIDATE_FETCH_LIMIT,
  );

  // Filter by threshold and exclude self
  const similar = results.filter(
    (r) => r.artifact.id !== episode.id && r.similarity >= SIMILARITY_THRESHOLD,
  );

  if (similar.length + 1 < PATTERN_THRESHOLD) return null;

  // Check if any similar episode already belongs to a pattern candidate
  // Single batch query (no N+1 problem)
  const episodeIds = similar.map(({ artifact }) => artifact.id);
  const existing = await repo.getPatternCandidateByAnyEpisode(episodeIds);
  if (existing) {
    const episodes = [...new Set([...existing.supportingEpisodes, episode.id])];
    await repo.updatePatternCandidate(existing.id, { supportingEpisodes: episodes });
    console.log(`[Distill] Updated pattern candidate ${existing.id} (${episodes.length} episodes)`);
    return await repo.getPatternCandidate(existing.id) ?? null;
  }

  // No existing pattern candidate — create a new one
  const content = safeParse(episode.content);
  const summary = String(content.summary ?? '');
  const outcome = String(content.outcome ?? (summary || 'pattern'));
  const tagLabel = episode.tags[0] ?? 'general';

  const candidate = await repo.createPatternCandidate({
    supportingEpisodes: [episode.id, ...similar.map((s) => s.artifact.id)],
    proposal: {
      name: `${tagLabel.charAt(0).toUpperCase() + tagLabel.slice(1)}: ${outcome.slice(0, 50)}`,
      template: buildTemplate(content),
      description: `Pattern from ${similar.length + 1} similar episodes: ${summary}`,
    },
  });

  await repo.logEvent('pattern_candidate_created', {
    candidateId: candidate.id,
    episodes: candidate.supportingEpisodes.length,
  });
  console.log(`[Distill] Pattern candidate created: ${candidate.id}`);
  return candidate;
}

// ---- Helpers ----

function safeParse(json: string): Record<string, unknown> {
  try { return JSON.parse(json); } catch { return {}; }
}

function buildTemplate(content: Record<string, unknown>): string {
  return `## Summary\n${content.summary ?? 'N/A'}\n\n## Context\n${content.context ?? 'N/A'}\n\n## Actions\n${Array.isArray(content.actions) ? content.actions.map((a: unknown) => `- ${a}`).join('\n') : '- N/A'}\n\n## Outcome\n${content.outcome ?? 'N/A'}`;
}
