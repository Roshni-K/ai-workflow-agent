/**
 * GET /api/v0/memory/search?q=<query>&repoId=<id>&userId=<id>&orgId=<id>&limit=<n>
 *
 * Scored memory search using the retriever pipeline.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getRepository } from '@/agents/services/memory';
import { retrieveMemories, embedQuery } from '@/agents/services/memory/retriever';
import type { ArtifactType } from '@/agents/services/memory/types';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl;
    const query = searchParams.get('q');

    if (!query) {
      return NextResponse.json({ error: 'Missing required parameter: q' }, { status: 400 });
    }

    const context = {
      orgId: searchParams.get('orgId') ?? 'default',
      repoId: searchParams.get('repoId') ?? undefined,
      userId: searchParams.get('userId') ?? undefined,
      limit: searchParams.get('limit') ? parseInt(searchParams.get('limit')!, 10) : 20,
      types: parseTypes(searchParams.get('types')),
    };

    const [repo, queryEmbedding] = await Promise.all([getRepository(), embedQuery(query)]);
    const results = await retrieveMemories(repo, query, context, { queryEmbedding });

    return NextResponse.json({
      query,
      results: results.map((r) => {
        const { embedding, ...artifact } = r.artifact;
        return { artifact, score: r.score, reasons: r.reasons };
      }),
      total: results.length,
    });
  } catch (error) {
    console.error('[Memory Search API] Error:', error);
    let message = 'Unknown error';
    if (error instanceof AggregateError) {
      message = error.errors.map((e: unknown) => e instanceof Error ? e.message : String(e)).join('; ');
    } else if (error instanceof Error) {
      message = error.message || String(error);
    }
    return NextResponse.json(
      { error: message },
      { status: 500 },
    );
  }
}

function parseTypes(value: string | null): ArtifactType[] | undefined {
  if (!value) return undefined;
  const valid = ['episodic', 'pattern', 'guardrail', 'fact', 'preference'] as const;
  const types = value.split(',').filter((t) => (valid as readonly string[]).includes(t)) as ArtifactType[];
  return types.length > 0 ? types : undefined;
}
