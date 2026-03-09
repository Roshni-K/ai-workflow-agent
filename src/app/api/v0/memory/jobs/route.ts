/**
 * Memory Decay Jobs API
 *
 * POST /api/v0/memory/jobs — Run decay/maintenance job
 * GET  /api/v0/memory/jobs — List past decay job results
 *
 * Lifecycle: active → deprecated → archived
 * Dual criteria: past TTL AND below minimum success count.
 * Also detects pattern-guardrail conflicts.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getRepository } from '@/agents/services/memory';
import {
  DECAY_RULES,
  shouldDeprecate,
  shouldArchive,
  calculateHealth,
  detectConflicts,
} from '@/agents/services/memory/decay';

const DecayBodySchema = z
  .object({
    dryRun: z.boolean().default(false),
  })
  .default({});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const parsed = DecayBodySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { dryRun } = parsed.data;
    const repo = await getRepository();

    const summary = {
      deprecated: 0,
      archived: 0,
      conflictsFound: 0,
      checked: 0,
      details: [] as string[],
    };

    // --- Pass 1: Deprecate active artifacts past their deprecation TTL ---
    const activeArtifacts = await repo.listArtifacts({ status: 'active', limit: 10000 });
    for (const artifact of activeArtifacts) {
      summary.checked++;

      if (shouldDeprecate(artifact)) {
        if (!dryRun) {
          await repo.updateArtifact(artifact.id, { status: 'deprecated' });
        }
        summary.deprecated++;
        const health = calculateHealth(artifact);
        summary.details.push(
          `${dryRun ? '[DRY] ' : ''}Deprecated ${artifact.type} "${artifact.title}" (${health.daysSinceUse}d inactive, ${artifact.successCount} uses, health ${health.health}%)`,
        );
      }
    }

    // --- Pass 2: Archive deprecated artifacts past their archive TTL ---
    const deprecatedArtifacts = await repo.listArtifacts({ status: 'deprecated', limit: 10000 });
    for (const artifact of deprecatedArtifacts) {
      summary.checked++;

      if (shouldArchive(artifact)) {
        if (!dryRun) {
          await repo.updateArtifact(artifact.id, { status: 'archived' });
        }
        summary.archived++;
        const health = calculateHealth(artifact);
        summary.details.push(
          `${dryRun ? '[DRY] ' : ''}Archived ${artifact.type} "${artifact.title}" (${health.daysSinceUse}d inactive, ${artifact.successCount} uses)`,
        );
      }
    }

    // --- Pass 3: Detect pattern-guardrail conflicts ---
    const activePatterns = await repo.listArtifacts({ type: 'pattern', status: 'active', limit: 10000 });
    const activeGuardrails = await repo.listArtifacts({
      type: 'guardrail',
      status: 'active',
      limit: 10000,
    });
    const conflicts = detectConflicts(activePatterns, activeGuardrails);

    for (const conflict of conflicts) {
      summary.conflictsFound++;
      const pattern = await repo.getArtifact(conflict.patternId);

      if (!dryRun && pattern) {
        await repo.updateArtifact(conflict.patternId, {
          status: 'deprecated',
          conflictsWith: [...pattern.conflictsWith, conflict.guardrailId],
        });
      }
      summary.details.push(
        `${dryRun ? '[DRY] ' : ''}Conflict: pattern ${conflict.patternId} deprecated — ${conflict.reason}`,
      );
    }

    if (!dryRun && (summary.deprecated > 0 || summary.archived > 0 || summary.conflictsFound > 0)) {
      await repo.logEvent('decay_job_completed', {
        deprecated: summary.deprecated,
        archived: summary.archived,
        conflictsFound: summary.conflictsFound,
        checked: summary.checked,
      });
    }

    return NextResponse.json({
      dryRun,
      ...summary,
      decayRules: DECAY_RULES,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 },
    );
  }
}

/** GET /api/v0/memory/jobs/history — past decay job results */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl;
    const limit = parseInt(searchParams.get('limit') ?? '10', 10);
    const repo = await getRepository();

    const events = await repo.getEvents({ eventType: 'decay_job_completed', limit });

    return NextResponse.json({ history: events });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 },
    );
  }
}
