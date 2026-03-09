/**
 * GET    /api/v0/memory/:id — get single artifact
 * PATCH  /api/v0/memory/:id — update artifact fields
 * DELETE /api/v0/memory/:id — soft delete (archive)
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getRepository } from '@/agents/services/memory';
import { MemoryStatusSchema } from '@/agents/services/memory/types';

type RouteContext = { params: Promise<{ id: string }> };

// ---- GET: single artifact ----

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const repo = await getRepository();
    const artifact = await repo.getArtifact(id);

    if (!artifact) {
      return NextResponse.json({ error: 'Artifact not found' }, { status: 404 });
    }

    return NextResponse.json({ artifact });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 },
    );
  }
}

// ---- PATCH: update artifact ----

const PatchBodySchema = z.object({
  title: z.string().min(1).max(500).optional(),
  content: z.string().min(1).optional(),
  tags: z.array(z.string()).optional(),
  confidence: z.number().min(0).max(1).optional(),
  validated: z.boolean().optional(),
  status: MemoryStatusSchema.optional(),
}).refine((data) => Object.keys(data).length > 0, { message: 'At least one field required' });

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const repo = await getRepository();

    const existing = await repo.getArtifact(id);
    if (!existing) {
      return NextResponse.json({ error: 'Artifact not found' }, { status: 404 });
    }

    const body = await request.json();
    const parsed = PatchBodySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const updated = await repo.updateArtifact(id, parsed.data);

    await repo.logEvent('artifact_updated_via_api', { artifactId: id, fields: Object.keys(parsed.data) });

    return NextResponse.json({ artifact: updated });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 },
    );
  }
}

// ---- DELETE: soft delete (archive) ----

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const repo = await getRepository();

    const existing = await repo.getArtifact(id);
    if (!existing) {
      return NextResponse.json({ error: 'Artifact not found' }, { status: 404 });
    }

    await repo.updateArtifact(id, { status: 'archived' });
    await repo.logEvent('artifact_archived_via_api', { artifactId: id });

    return NextResponse.json({ message: 'Artifact archived', id });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 },
    );
  }
}
