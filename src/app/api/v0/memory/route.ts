/**
 * GET  /api/v0/memory — list artifacts with filtering
 * POST /api/v0/memory — create a new memory artifact
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createVertexAIEmbeddings } from '@/agents/utils/vertex-embeddings';
import { getRepository } from '@/agents/services/memory';
import { extractTags } from '@/agents/services/memory/tag-extractor';
import {
  ArtifactTypeSchema,
  MemoryScopeSchema,
  MemoryStatusSchema,
  type ArtifactType,
  type MemoryScope,
  type MemoryStatus,
  type ArtifactFilters,
} from '@/agents/services/memory/types';

const EMBEDDING_MODEL = process.env.VERTEX_EMBEDDING_MODEL || 'text-embedding-005';

// ---- GET: list artifacts ----

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl;
    const repo = await getRepository();

    const typeParam = searchParams.get('type');
    const scopeParam = searchParams.get('scope');
    const statusParam = searchParams.get('status');

    const filters: ArtifactFilters = {
      type: typeParam ? ArtifactTypeSchema.parse(typeParam) as ArtifactType : undefined,
      scope: scopeParam ? MemoryScopeSchema.parse(scopeParam) as MemoryScope : undefined,
      status: statusParam ? MemoryStatusSchema.parse(statusParam) as MemoryStatus : 'active',
      repoId: searchParams.get('repoId') ?? undefined,
      orgId: searchParams.get('orgId') ?? undefined,
      tag: searchParams.get('tag') ?? undefined,
      limit: parseIntParam(searchParams.get('limit'), 50),
      offset: parseIntParam(searchParams.get('offset'), 0),
    };

    const artifacts = await repo.listArtifacts(filters);
    const total = await repo.countArtifacts(filters);

    return NextResponse.json({ artifacts, total, filters });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid filter parameter', details: error.flatten() },
        { status: 400 },
      );
    }
    console.error('[Memory API GET] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? (error.message || String(error)) : 'Unknown error' },
      { status: 500 },
    );
  }
}

// ---- POST: create artifact ----

const CreateBodySchema = z.object({
  type: ArtifactTypeSchema,
  scope: MemoryScopeSchema,
  title: z.string().min(1).max(500),
  content: z.string().min(1),
  tags: z.array(z.string()).optional(),
  repoId: z.string().optional(),
  orgId: z.string().default('default'),
  ownerUserId: z.string().optional(),
  confidence: z.number().min(0).max(1).default(1.0),
  validated: z.boolean().default(true),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = CreateBodySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { data } = parsed;
    const repo = await getRepository();

    const autoTags = extractTags(`${data.title} ${data.content}`, data.tags);

    const artifact = await repo.createArtifact({
      type: data.type,
      scope: data.scope,
      orgId: data.orgId,
      repoId: data.repoId,
      ownerUserId: data.ownerUserId,
      title: data.title,
      content: data.content,
      tags: autoTags,
      confidence: data.confidence,
      validated: data.validated,
      source: 'admin',
    });

    // Generate embedding (non-fatal)
    try {
      const embeddings = createVertexAIEmbeddings({ model: EMBEDDING_MODEL });
      const embedding = await embeddings.embedQuery(`${data.title} ${data.content}`.slice(0, 2000));
      await repo.updateArtifact(artifact.id, { embedding });
    } catch {
      // Embedding generation is optional
    }

    await repo.logEvent('artifact_created_via_api', { artifactId: artifact.id, type: data.type });

    return NextResponse.json({ artifact: await repo.getArtifact(artifact.id) }, { status: 201 });
  } catch (error) {
    console.error('[Memory API POST] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? (error.message || String(error)) : 'Unknown error' },
      { status: 500 },
    );
  }
}

// ---- Helpers ----

function parseIntParam(value: string | null, defaultValue: number): number {
  if (!value) return defaultValue;
  const n = parseInt(value, 10);
  return isNaN(n) ? defaultValue : Math.max(0, n);
}
