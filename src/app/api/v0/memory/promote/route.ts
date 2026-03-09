/**
 * POST /api/v0/memory/promote
 *
 * Promote a fact or pattern candidate to a full memory artifact.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createVertexAIEmbeddings } from '@/agents/utils/vertex-embeddings';
import { getRepository } from '@/agents/services/memory';
import { extractTags } from '@/agents/services/memory/tag-extractor';

const EMBEDDING_MODEL = process.env.VERTEX_EMBEDDING_MODEL || 'text-embedding-005';

const PromoteBodySchema = z.object({
  candidateId: z.string().min(1),
  candidateType: z.enum(['fact', 'pattern']),
  orgId: z.string().default('default'),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = PromoteBodySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { candidateId, candidateType, orgId } = parsed.data;
    const repo = await getRepository();

    if (candidateType === 'fact') {
      const candidate = await repo.getFactCandidate(candidateId);
      if (!candidate) {
        return NextResponse.json({ error: 'Fact candidate not found' }, { status: 404 });
      }
      if (candidate.promotedToFactId) {
        return NextResponse.json(
          { error: 'Already promoted', artifactId: candidate.promotedToFactId },
          { status: 409 },
        );
      }

      const artifact = await repo.createArtifact({
        type: 'fact',
        scope: candidate.scope,
        orgId,
        repoId: candidate.repoId,
        title: candidate.statement.slice(0, 100),
        content: candidate.statement,
        tags: extractTags(candidate.statement, ['fact']),
        confidence: 0.85,
        validated: true,
        source: 'admin',
      });

      await repo.updateFactCandidate(candidateId, { promotedToFactId: artifact.id });

      // Generate embedding (non-fatal)
      try {
        const embeddings = createVertexAIEmbeddings({ model: EMBEDDING_MODEL });
        const embedding = await embeddings.embedQuery(candidate.statement);
        await repo.updateArtifact(artifact.id, { embedding });
      } catch {
        // optional
      }

      await repo.logEvent('fact_candidate_promoted_via_api', { candidateId, artifactId: artifact.id });

      return NextResponse.json({ artifact: await repo.getArtifact(artifact.id), candidateId }, { status: 201 });
    }

    // Pattern candidate
    const candidate = await repo.getPatternCandidate(candidateId);
    if (!candidate) {
      return NextResponse.json({ error: 'Pattern candidate not found' }, { status: 404 });
    }
    if (candidate.validated) {
      return NextResponse.json({ error: 'Already validated/promoted' }, { status: 409 });
    }

    const artifact = await repo.createArtifact({
      type: 'pattern',
      scope: 'repo',
      orgId,
      title: candidate.proposal.name,
      content: JSON.stringify(candidate.proposal),
      tags: extractTags(candidate.proposal.description, ['pattern']),
      confidence: 0.8,
      validated: true,
      source: 'admin',
      derivedFrom: candidate.supportingEpisodes,
    });

    await repo.updatePatternCandidate(candidateId, { validated: true });

    // Generate embedding (non-fatal)
    try {
      const embeddings = createVertexAIEmbeddings({ model: EMBEDDING_MODEL });
      const embedding = await embeddings.embedQuery(`${candidate.proposal.name} ${candidate.proposal.description}`);
      await repo.updateArtifact(artifact.id, { embedding });
    } catch {
      // optional
    }

    await repo.logEvent('pattern_candidate_promoted_via_api', { candidateId, artifactId: artifact.id });

    return NextResponse.json({ artifact: await repo.getArtifact(artifact.id), candidateId }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 },
    );
  }
}
