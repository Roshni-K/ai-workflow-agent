/**
 * Store fact candidates. Auto-promote to fact artifact at 3+ supporting sessions.
 */

import { MemoryRepository } from '../db/repository';
import { extractTags } from '../tag-extractor';
import { embedQuery } from '../retriever';
import type { FactCandidate, MemoryScope } from '../types';

const PROMOTION_THRESHOLD = 3;

function normalizeStatement(s: string): string {
  return s.toLowerCase().trim().replace(/\s+/g, ' ').replace(/[.,!?;:]+$/g, '');
}

export async function storeFactCandidates(
  repo: MemoryRepository,
  facts: string[],
  sessionId: string,
  context: { repoId?: string; orgId: string; scope?: MemoryScope },
): Promise<FactCandidate[]> {
  const created: FactCandidate[] = [];

  for (const statement of facts) {
    const normalized = normalizeStatement(statement);
    const existing = await repo.getFactCandidateByStatement(normalized);

    if (existing) {
      const sessions = [...new Set([...existing.supportingSessions, sessionId])];
      await repo.updateFactCandidate(existing.id, { supportingSessions: sessions });

      if (sessions.length >= PROMOTION_THRESHOLD && !existing.promotedToFactId) {
        const fact = await repo.createArtifact({
          type: 'fact',
          scope: context.repoId ? 'repo' : 'org',
          orgId: context.orgId,
          repoId: context.repoId,
          title: existing.statement.slice(0, 100),
          content: JSON.stringify({
            statement: existing.statement,
            discoveredFrom: `${sessions.length} sessions`,
            firstSeen: existing.firstSeenAt,
          }),
          tags: extractTags(existing.statement, ['fact']),
          confidence: 0.85,
          source: 'auto',
        });

        await repo.updateFactCandidate(existing.id, { promotedToFactId: fact.id });

        // Generate embedding so the fact is discoverable via semantic search
        try {
          const embedding = await embedQuery(existing.statement);
          if (embedding) {
            await repo.updateArtifact(fact.id, { embedding });
          }
        } catch {
          console.warn(`[Distill] Embedding generation failed for promoted fact ${fact.id}`);
        }

        await repo.logEvent('fact_promoted', { factId: fact.id, candidateId: existing.id, sessions: sessions.length });
        console.log(`[Distill] Fact promoted: ${fact.id} from candidate ${existing.id}`);
      }
    } else {
      const candidate = await repo.createFactCandidate({
        statement: normalized,
        scope: context.scope ?? 'repo',
        repoId: context.repoId,
        supportingSessions: [sessionId],
      });
      created.push(candidate);
      await repo.logEvent('fact_candidate_created', { candidateId: candidate.id, statement: normalized });
    }
  }

  return created;
}
