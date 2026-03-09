import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite/vector';
import { initializeSchema } from '../schema';

let pglite: PGlite;

// Mock the connection module to use pglite
vi.mock('../connection', () => ({
  getPool: () => pglite,
  initializeDatabase: async () => {},
  getDatabaseUrl: () => 'postgresql://test@localhost:5432/test',
}));

// Import after mock setup
import { MemoryRepository } from '../repository';

beforeEach(async () => {
  pglite = new PGlite({ extensions: { vector } });
  await pglite.query('CREATE EXTENSION IF NOT EXISTS vector');
  await initializeSchema(pglite as unknown as import('pg').Pool);
});

afterEach(async () => {
  await pglite.close();
});

describe('MemoryRepository', () => {
  describe('artifacts', () => {
    it('creates and retrieves an artifact', async () => {
      const repo = new MemoryRepository();
      const artifact = await repo.createArtifact({
        type: 'episodic',
        scope: 'repo',
        orgId: 'default',
        title: 'Fixed auth timeout',
        content: JSON.stringify({ summary: 'Fixed token expiry issue' }),
        repoId: 'mithril',
        tags: ['auth', 'bugfix'],
        confidence: 0.85,
        source: 'auto',
      });

      expect(artifact.id).toMatch(/^mem_episodic_/);
      expect(artifact.type).toBe('episodic');
      expect(artifact.title).toBe('Fixed auth timeout');
      expect(artifact.tags).toEqual(['auth', 'bugfix']);
      expect(artifact.status).toBe('active');
      expect(artifact.source).toBe('auto');

      const retrieved = await repo.getArtifact(artifact.id);
      expect(retrieved).toEqual(artifact);
    });

    it('lists artifacts with filters', async () => {
      const repo = new MemoryRepository();
      await repo.createArtifact({ type: 'episodic', scope: 'repo', orgId: 'default', title: 'Ep1', content: '{}', repoId: 'mithril' });
      await repo.createArtifact({ type: 'fact', scope: 'repo', orgId: 'default', title: 'Fact1', content: '{}', repoId: 'mithril' });
      await repo.createArtifact({ type: 'episodic', scope: 'repo', orgId: 'default', title: 'Ep2', content: '{}', repoId: 'other' });

      expect(await repo.listArtifacts({ type: 'episodic' })).toHaveLength(2);
      expect(await repo.listArtifacts({ repoId: 'mithril' })).toHaveLength(2);
      expect(await repo.listArtifacts({ type: 'fact' })).toHaveLength(1);
      expect(await repo.listArtifacts({ limit: 1 })).toHaveLength(1);
    });

    it('updates an artifact', async () => {
      const repo = new MemoryRepository();
      const artifact = await repo.createArtifact({ type: 'guardrail', scope: 'repo', orgId: 'default', title: 'Rule', content: '{}' });

      const updated = await repo.updateArtifact(artifact.id, { title: 'Updated Rule', validated: true, tags: ['deploy'] });

      expect(updated?.title).toBe('Updated Rule');
      expect(updated?.validated).toBe(true);
      expect(updated?.tags).toEqual(['deploy']);
    });

    it('increments success count', async () => {
      const repo = new MemoryRepository();
      const artifact = await repo.createArtifact({ type: 'pattern', scope: 'repo', orgId: 'default', title: 'P1', content: '{}' });

      await repo.incrementSuccessCount(artifact.id);
      await repo.incrementSuccessCount(artifact.id);

      const result = await repo.getArtifact(artifact.id);
      expect(result?.successCount).toBe(2);
      expect(result?.lastUsedAt).toBeTruthy();
    });

    it('deletes an artifact', async () => {
      const repo = new MemoryRepository();
      const artifact = await repo.createArtifact({ type: 'episodic', scope: 'repo', orgId: 'default', title: 'Del', content: '{}' });

      expect(await repo.deleteArtifact(artifact.id)).toBe(true);
      expect(await repo.getArtifact(artifact.id)).toBeUndefined();
      expect(await repo.deleteArtifact('nonexistent')).toBe(false);
    });
  });

  describe('fact candidates', () => {
    it('creates and looks up by statement', async () => {
      const repo = new MemoryRepository();
      const candidate = await repo.createFactCandidate({
        statement: 'API uses cursor pagination',
        repoId: 'mithril',
        supportingSessions: ['sess-1'],
      });

      expect(candidate.id).toMatch(/^fc_/);
      expect(candidate.supportingSessions).toEqual(['sess-1']);

      const found = await repo.getFactCandidateByStatement('api uses cursor pagination');
      expect(found?.id).toBe(candidate.id);
    });

    it('lists unpromoted candidates', async () => {
      const repo = new MemoryRepository();
      await repo.createFactCandidate({ statement: 'Fact A', supportingSessions: ['s1'] });
      await repo.createFactCandidate({ statement: 'Fact B', supportingSessions: ['s1'] });

      expect(await repo.listFactCandidates(false)).toHaveLength(2);
      expect(await repo.listFactCandidates(true)).toHaveLength(0);
    });
  });

  describe('pattern candidates', () => {
    it('creates and looks up by episode', async () => {
      const repo = new MemoryRepository();
      const candidate = await repo.createPatternCandidate({
        supportingEpisodes: ['ep-1', 'ep-2'],
        proposal: { name: 'Pagination Pattern', template: '...', description: 'Cursor pagination' },
      });

      expect(candidate.id).toMatch(/^pc_/);
      const found = await repo.getPatternCandidateByAnyEpisode(['ep-1']);
      expect(found?.proposal.name).toBe('Pagination Pattern');
    });
  });

  describe('events and stats', () => {
    it('logs events and returns stats', async () => {
      const repo = new MemoryRepository();
      await repo.createArtifact({ type: 'episodic', scope: 'repo', orgId: 'default', title: 'Ep', content: '{}' });
      await repo.createArtifact({ type: 'fact', scope: 'org', orgId: 'default', title: 'F', content: '{}' });

      await repo.logEvent('artifact_created', { id: 'test' });
      const events = await repo.getEvents({ limit: 5 });
      expect(events).toHaveLength(1);
      expect(events[0].eventType).toBe('artifact_created');

      const stats = await repo.getStats();
      expect(stats.totalArtifacts).toBe(2);
      expect(stats.byType['episodic']).toBe(1);
      expect(stats.byType['fact']).toBe(1);
      expect(stats.byScope['repo']).toBe(1);
      expect(stats.byScope['org']).toBe(1);
    });
  });
});
