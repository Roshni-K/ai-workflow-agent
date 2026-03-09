import type pg from 'pg';

export async function initializeSchema(pool: pg.Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS memory_artifacts (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK(type IN ('episodic','pattern','guardrail','fact','preference')),
      scope TEXT NOT NULL CHECK(scope IN ('user','repo','org')),
      owner_user_id TEXT,
      repo_id TEXT,
      org_id TEXT NOT NULL DEFAULT 'default',
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      tags JSONB NOT NULL DEFAULT '[]',
      evidence JSONB NOT NULL DEFAULT '[]',
      derived_from JSONB NOT NULL DEFAULT '[]',
      conflicts_with JSONB NOT NULL DEFAULT '[]',
      confidence DOUBLE PRECISION NOT NULL DEFAULT 0.0,
      validated BOOLEAN NOT NULL DEFAULT false,
      success_count INTEGER NOT NULL DEFAULT 0,
      last_used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','deprecated','archived')),
      source TEXT NOT NULL DEFAULT 'auto' CHECK(source IN ('auto','explicit','admin')),
      embedding vector(768)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS fact_candidates (
      id TEXT PRIMARY KEY,
      statement TEXT NOT NULL,
      scope TEXT NOT NULL DEFAULT 'repo',
      repo_id TEXT,
      supporting_sessions JSONB NOT NULL DEFAULT '[]',
      first_seen_at TIMESTAMPTZ NOT NULL,
      promoted_to_fact_id TEXT,
      created_at TIMESTAMPTZ NOT NULL
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS pattern_candidates (
      id TEXT PRIMARY KEY,
      supporting_episodes JSONB NOT NULL DEFAULT '[]',
      proposal JSONB NOT NULL,
      validated BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS memory_events (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      payload JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL
    )
  `);

  // Indexes
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_artifacts_type ON memory_artifacts(type)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_artifacts_scope ON memory_artifacts(scope)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_artifacts_status ON memory_artifacts(status)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_artifacts_repo ON memory_artifacts(repo_id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_artifacts_org ON memory_artifacts(org_id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_artifacts_owner ON memory_artifacts(owner_user_id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_artifacts_created ON memory_artifacts(created_at)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_artifacts_last_used ON memory_artifacts(last_used_at)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_fact_candidates_statement ON fact_candidates(statement)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_pattern_candidates_episodes ON pattern_candidates USING GIN (supporting_episodes)`);

  console.log('[Memory] Schema initialized');
}
