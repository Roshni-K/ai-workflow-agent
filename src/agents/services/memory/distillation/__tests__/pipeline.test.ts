import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite/vector';
import { initializeSchema } from '../../db/schema';
import { MemoryRepository } from '../../db/repository';
import { extractFacts } from '../extract-facts';
import { storeFactCandidates } from '../store-fact-candidates';
import { extractGuardrail } from '../extract-guardrail';
import { checkPattern } from '../check-pattern';
import { extractTags } from '../../tag-extractor';
import type { EpisodeDraft } from '../../types';

let pglite: PGlite;

vi.mock('../../db/connection', () => ({
  getPool: () => pglite,
  initializeDatabase: async () => {},
  getDatabaseUrl: () => 'postgresql://test@localhost:5432/test',
}));

beforeEach(async () => {
  pglite = new PGlite({ extensions: { vector } });
  await pglite.query('CREATE EXTENSION IF NOT EXISTS vector');
  await initializeSchema(pglite as unknown as import('pg').Pool);
});

afterEach(async () => {
  await pglite.close();
});

const makeDraft = (overrides?: Partial<EpisodeDraft>): EpisodeDraft => ({
  sessionType: 'feature',
  summary: 'Added pagination to API endpoint',
  context: 'API returned all records without pagination',
  actions: ['Added cursor parameter', 'Updated query', 'Added tests'],
  outcome: 'API now supports cursor-based pagination',
  filesInvolved: ['src/api/routes.ts', 'src/api/pagination.ts'],
  learnings: [
    'The API uses cursor-based pagination with base64 encoded cursors',
    'Rate limiting is applied per-user via Redis',
  ],
  tags: ['api', 'pagination'],
  confidence: 0.85,
  ...overrides,
});

describe('extractTags', () => {
  it('extracts tags from content', () => {
    const tags = extractTags('Fixed authentication token expiry in React component');
    expect(tags).toContain('auth');
    expect(tags).toContain('react');
  });

  it('includes additional tags', () => {
    const tags = extractTags('some text', ['custom-tag']);
    expect(tags).toContain('custom-tag');
  });
});

describe('extractFacts', () => {
  it('keeps declarative facts, filters action verbs', () => {
    const draft = makeDraft({
      learnings: [
        'The API uses cursor-based pagination',
        'Add pagination to all endpoints',  // action verb - should be filtered
        'short',  // too short - should be filtered
        'Rate limiting is handled by Redis',
      ],
    });
    const facts = extractFacts(draft);
    expect(facts).toEqual([
      'The API uses cursor-based pagination',
      'Rate limiting is handled by Redis',
    ]);
  });
});

describe('storeFactCandidates', () => {
  it('creates new candidates', async () => {
    const repo = new MemoryRepository();
    const candidates = await storeFactCandidates(
      repo, ['API uses cursor pagination'], 'sess-1', { orgId: 'default', repoId: 'mithril' },
    );
    expect(candidates).toHaveLength(1);
    expect(await repo.listFactCandidates(false)).toHaveLength(1);
  });

  it('promotes at 3 sessions', async () => {
    const repo = new MemoryRepository();
    await storeFactCandidates(repo, ['API uses cursor pagination'], 'sess-1', { orgId: 'default', repoId: 'mithril' });
    await storeFactCandidates(repo, ['api uses cursor pagination'], 'sess-2', { orgId: 'default', repoId: 'mithril' });
    await storeFactCandidates(repo, ['api uses cursor pagination'], 'sess-3', { orgId: 'default', repoId: 'mithril' });

    const facts = await repo.listArtifacts({ type: 'fact' });
    expect(facts).toHaveLength(1);
    expect(facts[0].title).toBe('api uses cursor pagination');

    const promoted = await repo.listFactCandidates(true);
    expect(promoted).toHaveLength(1);
  });
});

describe('extractGuardrail', () => {
  it('extracts guardrail from bug_fix with missing items', () => {
    const draft = makeDraft({
      sessionType: 'bug_fix',
      context: 'Missing auth token in request headers',
      outcome: 'Added token validation middleware',
    });
    const guardrail = extractGuardrail(draft);
    expect(guardrail).not.toBeNull();
    expect(guardrail!.rule).toContain('verify');
    expect(guardrail!.tags).toContain('guardrail');
  });

  it('returns null for non bug_fix sessions', () => {
    const draft = makeDraft({ sessionType: 'feature' });
    expect(extractGuardrail(draft)).toBeNull();
  });
});

// Helper: generate a normalized 768-dim embedding for pattern tests
function makeTestEmbedding(seed: number): number[] {
  const emb = new Array(768).fill(0);
  emb[0] = Math.cos(seed * 0.1);
  emb[1] = Math.sin(seed * 0.1);
  emb[2] = 0.5;
  const mag = Math.sqrt(emb.reduce((s: number, v: number) => s + v * v, 0));
  return emb.map((v: number) => v / mag);
}

describe('checkPattern', () => {
  it('creates pattern candidate when 2+ similar episodes exist', async () => {
    const repo = new MemoryRepository();

    // Create two similar episodes with same tags and similar embeddings
    const ep1 = await repo.createArtifact({
      type: 'episodic', scope: 'repo', orgId: 'default', repoId: 'mithril',
      title: 'Added pagination to users API',
      content: JSON.stringify({ summary: 'Added pagination', outcome: 'cursor pagination works' }),
      tags: ['api', 'pagination'],
      embedding: makeTestEmbedding(1),
    });
    const ep2 = await repo.createArtifact({
      type: 'episodic', scope: 'repo', orgId: 'default', repoId: 'mithril',
      title: 'Added pagination to orders API',
      content: JSON.stringify({ summary: 'Added pagination', outcome: 'cursor pagination works' }),
      tags: ['api', 'pagination'],
      embedding: makeTestEmbedding(1.01),
    });

    // Re-fetch ep2 to include embedding from DB
    const ep2Full = (await repo.getArtifact(ep2.id))!;
    const candidate = await checkPattern(repo, ep2Full);
    expect(candidate).not.toBeNull();
    expect(candidate!.supportingEpisodes).toContain(ep1.id);
    expect(candidate!.supportingEpisodes).toContain(ep2.id);
  });

  it('returns null when not enough similar episodes', async () => {
    const repo = new MemoryRepository();
    const ep = await repo.createArtifact({
      type: 'episodic', scope: 'repo', orgId: 'default', repoId: 'mithril',
      title: 'Unique task', content: JSON.stringify({ summary: 'unique' }), tags: ['unique'],
      embedding: makeTestEmbedding(50), // dissimilar to everything else
    });
    // Re-fetch to include embedding
    const epFull = (await repo.getArtifact(ep.id))!;
    expect(await checkPattern(repo, epFull)).toBeNull();
  });
});
