import { randomUUID } from 'crypto';
import { getPool } from './connection';
import type pg from 'pg';
import type {
  MemoryArtifact,
  ArtifactType,
  MemoryScope,
  MemoryStatus,
  MemorySource,
  EvidenceRef,
  FactCandidate,
  PatternCandidate,
  PatternProposal,
  ArtifactFilters,
} from '../types';

// ============ Vector Helpers ============

/** Convert number[] to pgvector literal string '[0.1,0.2,...]' */
function toVectorLiteral(embedding: number[]): string {
  return `[${embedding.join(',')}]`;
}

/** Parse pgvector string back to number[] */
function parseVector(val: unknown): number[] | undefined {
  if (!val) return undefined;
  if (typeof val === 'string') {
    // pgvector returns '[0.1,0.2,...]'
    return JSON.parse(val.replace(/^\[/, '[').replace(/]$/, ']'));
  }
  return undefined;
}

// ============ Row Mappers ============

function rowToArtifact(row: Record<string, unknown>): MemoryArtifact {
  return {
    id: row.id as string,
    type: row.type as ArtifactType,
    scope: row.scope as MemoryScope,
    ownerUserId: (row.owner_user_id as string) || undefined,
    repoId: (row.repo_id as string) || undefined,
    orgId: row.org_id as string,
    title: row.title as string,
    content: row.content as string,
    tags: row.tags as string[],
    evidence: row.evidence as EvidenceRef[],
    derivedFrom: row.derived_from as string[],
    conflictsWith: row.conflicts_with as string[],
    confidence: row.confidence as number,
    validated: row.validated as boolean,
    successCount: row.success_count as number,
    lastUsedAt: row.last_used_at ? (row.last_used_at as Date).toISOString() : null,
    createdAt: (row.created_at as Date).toISOString(),
    updatedAt: (row.updated_at as Date).toISOString(),
    status: row.status as MemoryStatus,
    source: row.source as MemorySource,
    embedding: parseVector(row.embedding),
  };
}

function rowToFactCandidate(row: Record<string, unknown>): FactCandidate {
  return {
    id: row.id as string,
    statement: row.statement as string,
    scope: (row.scope as MemoryScope) || 'repo',
    repoId: (row.repo_id as string) || undefined,
    supportingSessions: row.supporting_sessions as string[],
    firstSeenAt: (row.first_seen_at as Date).toISOString(),
    promotedToFactId: (row.promoted_to_fact_id as string) || null,
    createdAt: (row.created_at as Date).toISOString(),
  };
}

function rowToPatternCandidate(row: Record<string, unknown>): PatternCandidate {
  return {
    id: row.id as string,
    supportingEpisodes: row.supporting_episodes as string[],
    proposal: row.proposal as PatternProposal,
    validated: row.validated as boolean,
    createdAt: (row.created_at as Date).toISOString(),
  };
}

// ============ Repository ============

export class MemoryRepository {
  private get pool(): pg.Pool {
    return getPool();
  }

  // ---- Artifacts ----

  async createArtifact(params: {
    type: ArtifactType;
    scope: MemoryScope;
    orgId: string;
    title: string;
    content: string;
    ownerUserId?: string;
    repoId?: string;
    tags?: string[];
    evidence?: EvidenceRef[];
    derivedFrom?: string[];
    confidence?: number;
    validated?: boolean;
    source?: MemorySource;
    embedding?: number[];
  }): Promise<MemoryArtifact> {
    const id = `mem_${params.type}_${randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();

    await this.pool.query(
      `INSERT INTO memory_artifacts (
        id, type, scope, owner_user_id, repo_id, org_id, title, content,
        tags, evidence, derived_from, conflicts_with, confidence, validated,
        success_count, last_used_at, created_at, updated_at, status, source, embedding
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8,
        $9, $10, $11, '[]', $12, $13, 0, NULL, $14, $15, 'active', $16, $17
      )`,
      [
        id,
        params.type,
        params.scope,
        params.ownerUserId ?? null,
        params.repoId ?? null,
        params.orgId,
        params.title,
        params.content,
        JSON.stringify(params.tags ?? []),
        JSON.stringify(params.evidence ?? []),
        JSON.stringify(params.derivedFrom ?? []),
        params.confidence ?? 0,
        params.validated ?? false,
        now,
        now,
        params.source ?? 'auto',
        params.embedding ? toVectorLiteral(params.embedding) : null,
      ],
    );

    return (await this.getArtifact(id))!;
  }

  async getArtifact(id: string): Promise<MemoryArtifact | undefined> {
    const { rows } = await this.pool.query('SELECT * FROM memory_artifacts WHERE id = $1', [id]);
    return rows[0] ? rowToArtifact(rows[0] as Record<string, unknown>) : undefined;
  }

  async listArtifacts(filters?: ArtifactFilters): Promise<MemoryArtifact[]> {
    const conditions: string[] = [];
    const values: unknown[] = [];
    let paramIdx = 1;

    if (filters?.type) { conditions.push(`type = $${paramIdx++}`); values.push(filters.type); }
    if (filters?.scope) { conditions.push(`scope = $${paramIdx++}`); values.push(filters.scope); }
    if (filters?.status) { conditions.push(`status = $${paramIdx++}`); values.push(filters.status); }
    if (filters?.repoId && filters?.orgId) {
      // Include repo-specific artifacts + org-wide artifacts within the same org
      conditions.push(`(repo_id = $${paramIdx++} OR (scope = 'org' AND org_id = $${paramIdx++}))`);
      values.push(filters.repoId, filters.orgId);
    } else if (filters?.repoId) {
      conditions.push(`repo_id = $${paramIdx++}`); values.push(filters.repoId);
    } else if (filters?.orgId) {
      conditions.push(`org_id = $${paramIdx++}`); values.push(filters.orgId);
    }
    if (filters?.ownerUserId) { conditions.push(`owner_user_id = $${paramIdx++}`); values.push(filters.ownerUserId); }
    if (filters?.tag) { conditions.push(`tags @> $${paramIdx++}::jsonb`); values.push(JSON.stringify([filters.tag])); }

    let sql = 'SELECT * FROM memory_artifacts';
    if (conditions.length) sql += ' WHERE ' + conditions.join(' AND ');
    sql += ' ORDER BY created_at DESC';
    if (filters?.limit) { sql += ` LIMIT $${paramIdx++}`; values.push(filters.limit); }
    if (filters?.offset) { sql += ` OFFSET $${paramIdx++}`; values.push(filters.offset); }

    const { rows } = await this.pool.query(sql, values);
    return (rows as Record<string, unknown>[]).map(rowToArtifact);
  }

  async countArtifacts(filters?: Omit<ArtifactFilters, 'limit' | 'offset'>): Promise<number> {
    const conditions: string[] = [];
    const values: unknown[] = [];
    let paramIdx = 1;

    if (filters?.type) { conditions.push(`type = $${paramIdx++}`); values.push(filters.type); }
    if (filters?.scope) { conditions.push(`scope = $${paramIdx++}`); values.push(filters.scope); }
    if (filters?.status) { conditions.push(`status = $${paramIdx++}`); values.push(filters.status); }
    if (filters?.repoId) { conditions.push(`repo_id = $${paramIdx++}`); values.push(filters.repoId); }
    if (filters?.orgId) { conditions.push(`org_id = $${paramIdx++}`); values.push(filters.orgId); }
    if (filters?.ownerUserId) { conditions.push(`owner_user_id = $${paramIdx++}`); values.push(filters.ownerUserId); }
    if (filters?.tag) { conditions.push(`tags @> $${paramIdx++}::jsonb`); values.push(JSON.stringify([filters.tag])); }

    let sql = 'SELECT COUNT(*) as count FROM memory_artifacts';
    if (conditions.length) sql += ' WHERE ' + conditions.join(' AND ');

    const { rows } = await this.pool.query(sql, values);
    return parseInt(rows[0].count as string, 10);
  }

  async updateArtifact(
    id: string,
    updates: Partial<{
      title: string;
      content: string;
      tags: string[];
      evidence: EvidenceRef[];
      conflictsWith: string[];
      confidence: number;
      validated: boolean;
      successCount: number;
      lastUsedAt: string;
      status: MemoryStatus;
      embedding: number[];
    }>,
  ): Promise<MemoryArtifact | undefined> {
    const setClauses: string[] = [];
    const values: unknown[] = [];
    let paramIdx = 1;

    const fieldMap: Array<[string, string, (v: unknown) => unknown]> = [
      ['title', 'title', (v) => v],
      ['content', 'content', (v) => v],
      ['tags', 'tags', (v) => JSON.stringify(v)],
      ['evidence', 'evidence', (v) => JSON.stringify(v)],
      ['conflictsWith', 'conflicts_with', (v) => JSON.stringify(v)],
      ['confidence', 'confidence', (v) => v],
      ['validated', 'validated', (v) => v],
      ['successCount', 'success_count', (v) => v],
      ['lastUsedAt', 'last_used_at', (v) => v],
      ['status', 'status', (v) => v],
      ['embedding', 'embedding', (v) => toVectorLiteral(v as number[])],
    ];

    for (const [key, col, transform] of fieldMap) {
      const val = (updates as Record<string, unknown>)[key];
      if (val !== undefined) {
        setClauses.push(`${col} = $${paramIdx++}`);
        values.push(transform(val));
      }
    }

    if (!setClauses.length) return this.getArtifact(id);

    setClauses.push(`updated_at = $${paramIdx++}`);
    values.push(new Date().toISOString());
    values.push(id);

    await this.pool.query(
      `UPDATE memory_artifacts SET ${setClauses.join(', ')} WHERE id = $${paramIdx}`,
      values,
    );
    return this.getArtifact(id);
  }

  async incrementSuccessCount(id: string): Promise<void> {
    const now = new Date().toISOString();
    await this.pool.query(
      'UPDATE memory_artifacts SET success_count = success_count + 1, last_used_at = $1, updated_at = $2 WHERE id = $3',
      [now, now, id],
    );
  }

  async deleteArtifact(id: string): Promise<boolean> {
    const result = await this.pool.query('DELETE FROM memory_artifacts WHERE id = $1', [id]);
    // pg uses rowCount, pglite uses affectedRows
    const affected = result.rowCount ?? (result as unknown as { affectedRows?: number }).affectedRows ?? 0;
    return affected > 0;
  }

  // ---- Fact Candidates ----

  async createFactCandidate(params: {
    statement: string;
    scope?: MemoryScope;
    repoId?: string;
    supportingSessions: string[];
  }): Promise<FactCandidate> {
    const id = `fc_${randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();

    await this.pool.query(
      `INSERT INTO fact_candidates (id, statement, scope, repo_id, supporting_sessions, first_seen_at, promoted_to_fact_id, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, NULL, $7)`,
      [id, params.statement, params.scope ?? 'repo', params.repoId ?? null, JSON.stringify(params.supportingSessions), now, now],
    );

    return (await this.getFactCandidate(id))!;
  }

  async getFactCandidate(id: string): Promise<FactCandidate | undefined> {
    const { rows } = await this.pool.query('SELECT * FROM fact_candidates WHERE id = $1', [id]);
    return rows[0] ? rowToFactCandidate(rows[0] as Record<string, unknown>) : undefined;
  }

  async getFactCandidateByStatement(statement: string): Promise<FactCandidate | undefined> {
    const { rows } = await this.pool.query(
      'SELECT * FROM fact_candidates WHERE LOWER(statement) = LOWER($1)',
      [statement],
    );
    return rows[0] ? rowToFactCandidate(rows[0] as Record<string, unknown>) : undefined;
  }

  async listFactCandidates(promoted?: boolean): Promise<FactCandidate[]> {
    let sql = 'SELECT * FROM fact_candidates';
    if (promoted === true) sql += ' WHERE promoted_to_fact_id IS NOT NULL';
    else if (promoted === false) sql += ' WHERE promoted_to_fact_id IS NULL';
    sql += ' ORDER BY created_at DESC';
    const { rows } = await this.pool.query(sql);
    return (rows as Record<string, unknown>[]).map(rowToFactCandidate);
  }

  async updateFactCandidate(
    id: string,
    updates: Partial<{ supportingSessions: string[]; promotedToFactId: string }>,
  ): Promise<FactCandidate | undefined> {
    const setClauses: string[] = [];
    const values: unknown[] = [];
    let paramIdx = 1;

    if (updates.supportingSessions !== undefined) {
      setClauses.push(`supporting_sessions = $${paramIdx++}`);
      values.push(JSON.stringify(updates.supportingSessions));
    }
    if (updates.promotedToFactId !== undefined) {
      setClauses.push(`promoted_to_fact_id = $${paramIdx++}`);
      values.push(updates.promotedToFactId);
    }

    if (!setClauses.length) return this.getFactCandidate(id);
    values.push(id);
    await this.pool.query(
      `UPDATE fact_candidates SET ${setClauses.join(', ')} WHERE id = $${paramIdx}`,
      values,
    );
    return this.getFactCandidate(id);
  }

  // ---- Pattern Candidates ----

  async createPatternCandidate(params: {
    supportingEpisodes: string[];
    proposal: PatternProposal;
  }): Promise<PatternCandidate> {
    const id = `pc_${randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();

    await this.pool.query(
      `INSERT INTO pattern_candidates (id, supporting_episodes, proposal, validated, created_at)
       VALUES ($1, $2, $3, false, $4)`,
      [id, JSON.stringify(params.supportingEpisodes), JSON.stringify(params.proposal), now],
    );

    return (await this.getPatternCandidate(id))!;
  }

  async getPatternCandidate(id: string): Promise<PatternCandidate | undefined> {
    const { rows } = await this.pool.query('SELECT * FROM pattern_candidates WHERE id = $1', [id]);
    return rows[0] ? rowToPatternCandidate(rows[0] as Record<string, unknown>) : undefined;
  }

  async getPatternCandidateByAnyEpisode(episodeIds: string[]): Promise<PatternCandidate | undefined> {
    if (episodeIds.length === 0) return undefined;

    // Single query: find ANY pattern containing ANY of the episode IDs (no N+1)
    // Checks if supporting_episodes JSONB array contains any element from episodeIds
    const placeholders = episodeIds.map((_, i) => `supporting_episodes @> $${i + 1}::jsonb`).join(' OR ');
    const jsonValues = episodeIds.map((id) => JSON.stringify([id]));

    const { rows } = await this.pool.query(
      `SELECT * FROM pattern_candidates
       WHERE (${placeholders})
       AND validated = false
       LIMIT 1`,
      jsonValues,
    );
    return rows[0] ? rowToPatternCandidate(rows[0] as Record<string, unknown>) : undefined;
  }

  async listPatternCandidates(validated?: boolean): Promise<PatternCandidate[]> {
    let sql = 'SELECT * FROM pattern_candidates';
    const values: unknown[] = [];
    if (validated !== undefined) { sql += ' WHERE validated = $1'; values.push(validated); }
    sql += ' ORDER BY created_at DESC';
    const { rows } = await this.pool.query(sql, values);
    return (rows as Record<string, unknown>[]).map(rowToPatternCandidate);
  }

  async updatePatternCandidate(
    id: string,
    updates: Partial<{ supportingEpisodes: string[]; proposal: PatternProposal; validated: boolean }>,
  ): Promise<PatternCandidate | undefined> {
    const setClauses: string[] = [];
    const values: unknown[] = [];
    let paramIdx = 1;

    if (updates.supportingEpisodes !== undefined) {
      setClauses.push(`supporting_episodes = $${paramIdx++}`);
      values.push(JSON.stringify(updates.supportingEpisodes));
    }
    if (updates.proposal !== undefined) {
      setClauses.push(`proposal = $${paramIdx++}`);
      values.push(JSON.stringify(updates.proposal));
    }
    if (updates.validated !== undefined) {
      setClauses.push(`validated = $${paramIdx++}`);
      values.push(updates.validated);
    }

    if (!setClauses.length) return this.getPatternCandidate(id);
    values.push(id);
    await this.pool.query(
      `UPDATE pattern_candidates SET ${setClauses.join(', ')} WHERE id = $${paramIdx}`,
      values,
    );
    return this.getPatternCandidate(id);
  }

  // ---- Events ----

  async logEvent(eventType: string, payload: unknown): Promise<void> {
    const id = `evt_${randomUUID().slice(0, 12)}`;
    await this.pool.query(
      'INSERT INTO memory_events (id, event_type, payload, created_at) VALUES ($1, $2, $3, $4)',
      [id, eventType, JSON.stringify(payload), new Date().toISOString()],
    );
  }

  async getEvents(params?: { eventType?: string; limit?: number; since?: string }): Promise<Array<{
    id: string; eventType: string; payload: unknown; createdAt: string;
  }>> {
    const conditions: string[] = [];
    const values: unknown[] = [];
    let paramIdx = 1;

    if (params?.eventType) { conditions.push(`event_type = $${paramIdx++}`); values.push(params.eventType); }
    if (params?.since) { conditions.push(`created_at > $${paramIdx++}`); values.push(params.since); }

    let sql = 'SELECT * FROM memory_events';
    if (conditions.length) sql += ' WHERE ' + conditions.join(' AND ');
    sql += ' ORDER BY created_at DESC';
    if (params?.limit) { sql += ` LIMIT $${paramIdx++}`; values.push(params.limit); }

    const { rows } = await this.pool.query(sql, values);
    return (rows as Record<string, unknown>[]).map((row) => ({
      id: row.id as string,
      eventType: row.event_type as string,
      payload: row.payload,
      createdAt: (row.created_at as Date).toISOString(),
    }));
  }

  // ---- Stats ----

  async getStats(): Promise<{
    totalArtifacts: number;
    byType: Record<string, number>;
    byStatus: Record<string, number>;
    byScope: Record<string, number>;
    factCandidates: number;
    patternCandidates: number;
  }> {
    const totalRes = await this.pool.query('SELECT COUNT(*) as count FROM memory_artifacts');
    const total = parseInt(totalRes.rows[0].count as string, 10);

    const byType: Record<string, number> = {};
    const typeRes = await this.pool.query('SELECT type, COUNT(*) as count FROM memory_artifacts GROUP BY type');
    for (const row of typeRes.rows as Array<{ type: string; count: string }>) {
      byType[row.type] = parseInt(row.count, 10);
    }

    const byStatus: Record<string, number> = {};
    const statusRes = await this.pool.query('SELECT status, COUNT(*) as count FROM memory_artifacts GROUP BY status');
    for (const row of statusRes.rows as Array<{ status: string; count: string }>) {
      byStatus[row.status] = parseInt(row.count, 10);
    }

    const byScope: Record<string, number> = {};
    const scopeRes = await this.pool.query('SELECT scope, COUNT(*) as count FROM memory_artifacts GROUP BY scope');
    for (const row of scopeRes.rows as Array<{ scope: string; count: string }>) {
      byScope[row.scope] = parseInt(row.count, 10);
    }

    const factRes = await this.pool.query('SELECT COUNT(*) as count FROM fact_candidates WHERE promoted_to_fact_id IS NULL');
    const factCandidates = parseInt(factRes.rows[0].count as string, 10);

    const patternRes = await this.pool.query('SELECT COUNT(*) as count FROM pattern_candidates WHERE validated = false');
    const patternCandidates = parseInt(patternRes.rows[0].count as string, 10);

    return { totalArtifacts: total, byType, byStatus, byScope, factCandidates, patternCandidates };
  }

  // ---- Vector Search ----

  async findSimilar(
    queryEmbedding: number[],
    filters: ArtifactFilters,
    limit: number,
  ): Promise<Array<{ artifact: MemoryArtifact; similarity: number }>> {
    const conditions: string[] = ['embedding IS NOT NULL'];
    const values: unknown[] = [toVectorLiteral(queryEmbedding)];
    let paramIdx = 2;

    if (filters.type) { conditions.push(`type = $${paramIdx++}`); values.push(filters.type); }
    if (filters.scope) { conditions.push(`scope = $${paramIdx++}`); values.push(filters.scope); }
    if (filters.status) { conditions.push(`status = $${paramIdx++}`); values.push(filters.status); }
    if (filters.repoId && filters.orgId) {
      conditions.push(`(repo_id = $${paramIdx++} OR (scope = 'org' AND org_id = $${paramIdx++}))`);
      values.push(filters.repoId, filters.orgId);
    } else if (filters.repoId) {
      conditions.push(`repo_id = $${paramIdx++}`); values.push(filters.repoId);
    } else if (filters.orgId) {
      conditions.push(`org_id = $${paramIdx++}`); values.push(filters.orgId);
    }

    const sql = `
      SELECT *, 1 - (embedding <=> $1::vector) AS similarity
      FROM memory_artifacts
      WHERE ${conditions.join(' AND ')}
      ORDER BY embedding <=> $1::vector
      LIMIT $${paramIdx}
    `;
    values.push(limit);

    const { rows } = await this.pool.query(sql, values);
    return (rows as Record<string, unknown>[]).map((row) => ({
      artifact: rowToArtifact(row),
      similarity: row.similarity as number,
    }));
  }
}
