/**
 * GET /api/v0/memory/health — Memory health scores
 *
 * Returns active memory artifacts with computed health scores,
 * sorted by health (ascending by default = most at-risk first).
 */

import { NextRequest, NextResponse } from 'next/server';
import { getRepository } from '@/agents/services/memory';
import { ArtifactTypeSchema, type ArtifactType } from '@/agents/services/memory/types';
import { calculateHealth, DECAY_RULES } from '@/agents/services/memory/decay';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl;
    const repo = await getRepository();

    const typeParam = searchParams.get('type');
    const sortBy = searchParams.get('sortBy') ?? 'health';
    const limit = Math.max(1, parseInt(searchParams.get('limit') ?? '50', 10));
    const offset = Math.max(0, parseInt(searchParams.get('offset') ?? '0', 10));

    const type = typeParam ? (ArtifactTypeSchema.parse(typeParam) as ArtifactType) : undefined;

    const artifacts = await repo.listArtifacts({
      status: 'active',
      type,
      limit: 10000, // fetch all active, we sort and paginate client-side
    });

    const items = artifacts.map((artifact) => {
      const health = calculateHealth(artifact);
      return { artifact, ...health };
    });

    // Sort
    if (sortBy === 'daysSinceUse') {
      items.sort((a, b) => b.daysSinceUse - a.daysSinceUse);
    } else {
      // default: sort by health ascending (most at-risk first)
      items.sort((a, b) => a.health - b.health);
    }

    const total = items.length;
    const paged = items.slice(offset, offset + limit);

    return NextResponse.json({ items: paged, total, decayRules: DECAY_RULES });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 },
    );
  }
}
