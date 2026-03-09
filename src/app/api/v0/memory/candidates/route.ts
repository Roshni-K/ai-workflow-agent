/**
 * GET /api/v0/memory/candidates?type=fact|pattern&promoted=true|false
 *
 * List fact or pattern candidates with their metadata.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getRepository } from '@/agents/services/memory';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl;
    const type = searchParams.get('type') ?? 'fact';
    const promotedParam = searchParams.get('promoted');
    const promoted = promotedParam === 'true' ? true : promotedParam === 'false' ? false : undefined;

    const repo = await getRepository();

    if (type === 'pattern') {
      const validated = promotedParam === 'true' ? true : promotedParam === 'false' ? false : undefined;
      const candidates = await repo.listPatternCandidates(validated);
      return NextResponse.json({
        type: 'pattern',
        candidates: candidates.map((c) => ({
          ...c,
          sessionCount: c.supportingEpisodes.length,
        })),
        total: candidates.length,
      });
    }

    // Default: fact candidates
    const candidates = await repo.listFactCandidates(promoted);
    return NextResponse.json({
      type: 'fact',
      candidates: candidates.map((c) => ({
        ...c,
        sessionCount: c.supportingSessions.length,
        readyForPromotion: c.supportingSessions.length >= 3 && !c.promotedToFactId,
      })),
      total: candidates.length,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 },
    );
  }
}
