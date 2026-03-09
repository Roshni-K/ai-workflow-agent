import type pg from 'pg';

/**
 * Run database migrations.
 * Uses a schema_migrations table to track applied versions.
 */
export async function runMigrations(pool: pg.Pool): Promise<void> {
  // Ensure migrations tracking table exists (guard for non-owner DB users)
  const { rows: exists } = await pool.query(
    "SELECT 1 FROM information_schema.tables WHERE table_name = 'schema_migrations'",
  );
  if (!exists.length) {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
  }

  const { rows } = await pool.query<{ version: number }>(
    'SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1',
  );
  const currentVersion = rows[0]?.version ?? 0;

  if (currentVersion < 1) {
    // v1 is the initial schema — already applied by initializeSchema
    await pool.query('INSERT INTO schema_migrations (version) VALUES ($1)', [1]);
    console.log('[Memory] Migration v1 applied (initial schema)');
  }

  if (currentVersion < 2) {
    // v2: Promote stale repo_id values (old short format like "mithril") to org-wide.
    //
    // We can't reliably backfill the correct repo_id (e.g., "org-repo")
    // because .aura/repos/ may not exist at startup.
    // Setting repo_id = NULL AND scope = 'org' makes these memories org-wide
    // so they remain accessible via the (repo_id = $X OR scope = 'org') query.
    const { rows: staleRows } = await pool.query<{ repo_id: string; cnt: string }>(
      `SELECT repo_id, COUNT(*) as cnt FROM memory_artifacts
       WHERE repo_id IS NOT NULL AND repo_id NOT LIKE '%-%'
       GROUP BY repo_id`
    );

    if (staleRows.length > 0) {
      const result = await pool.query(
        `UPDATE memory_artifacts SET repo_id = NULL, scope = 'org'
         WHERE repo_id IS NOT NULL AND repo_id NOT LIKE '%-%'`
      );
      for (const row of staleRows) {
        console.log(`[Memory] Migration v2: promoted stale repo_id "${row.repo_id}" to org scope (${row.cnt} rows)`);
      }
      console.log(`[Memory] Migration v2: promoted ${result.rowCount ?? 0} rows to org scope`);
    }

    await pool.query('INSERT INTO schema_migrations (version) VALUES ($1)', [2]);
    console.log('[Memory] Migration v2 applied');
  }
}
