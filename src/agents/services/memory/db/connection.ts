import pg from 'pg';
import { initializeSchema } from './schema';
import { runMigrations } from './migrations';

const { Pool } = pg;

export interface DatabaseConfig {
  host: string;
  port: number;
  user: string;
  password?: string;
  database: string;
  ssl?: boolean;
  max?: number;
}

function getConfig(): DatabaseConfig {
  return {
    host: process.env.DATABASE_HOST || 'localhost',
    port: parseInt(process.env.DATABASE_PORT || '5432', 10),
    user: process.env.DATABASE_USER || 'aura_db_admin',
    password: process.env.DATABASE_PASSWORD || undefined,
    database: process.env.DATABASE_NAME || 'aura',
    ssl: process.env.DATABASE_SSL === 'true',
    max: 10,
  };
}

/**
 * Build a postgresql:// connection string from env vars.
 * Used by PostgresSaver (checkpointer) which expects a connection string.
 */
export function getDatabaseUrl(): string {
  const cfg = getConfig();
  const userPart = cfg.password
    ? `${encodeURIComponent(cfg.user)}:${encodeURIComponent(cfg.password)}`
    : encodeURIComponent(cfg.user);
  const sslParam = cfg.ssl ? '?sslmode=require' : '';
  return `postgresql://${userPart}@${cfg.host}:${cfg.port}/${cfg.database}${sslParam}`;
}

// Singleton via globalThis to survive Next.js module reloads
const globalStore = globalThis as unknown as {
  __auraMemoryPool?: pg.Pool;
  __auraDbInitialized?: boolean;
};

export function getPool(): pg.Pool {
  if (!globalStore.__auraMemoryPool) {
    const cfg = getConfig();
    globalStore.__auraMemoryPool = new Pool({
      host: cfg.host,
      port: cfg.port,
      user: cfg.user,
      password: cfg.password,
      database: cfg.database,
      ssl: cfg.ssl ? { rejectUnauthorized: false } : false,
      max: cfg.max,
    });

    console.log(`[Memory] PostgreSQL pool created (${cfg.host}:${cfg.port}/${cfg.database})`);
  }
  return globalStore.__auraMemoryPool;
}

export async function initializeDatabase(): Promise<void> {
  if (globalStore.__auraDbInitialized) return;

  const pool = getPool();

  // Check if schema already exists (may be owned by a different DB user)
  const { rows } = await pool.query(
    "SELECT 1 FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'memory_artifacts'",
  );

  if (!rows.length) {
    // First-time setup: create extension, tables, indexes.
    // If DDL fails with 42501 (not owner), the schema was likely created by
    // another user — fall through and let DML queries work normally.
    try {
      await pool.query('CREATE EXTENSION IF NOT EXISTS vector');
      await initializeSchema(pool);
    } catch (err: unknown) {
      const pgErr = err as { code?: string };
      if (pgErr.code === '42501') {
        console.log('[Memory] Skipping schema creation (non-owner DB user)');
      } else {
        throw err;
      }
    }
  }

  // Migrations always run — they track applied versions internally.
  // Wrap in try-catch: if the DB user is not the table owner, DDL inside
  // migrations (e.g. CREATE TABLE schema_migrations) will fail with 42501.
  // That's fine — the tables already exist and DML will work.
  try {
    await runMigrations(pool);
  } catch (err: unknown) {
    const pgErr = err as { code?: string };
    if (pgErr.code === '42501') {
      console.log('[Memory] Skipping migrations (non-owner DB user)');
    } else {
      throw err;
    }
  }

  globalStore.__auraDbInitialized = true;
}

export async function closeDatabase(): Promise<void> {
  if (globalStore.__auraMemoryPool) {
    await globalStore.__auraMemoryPool.end();
    globalStore.__auraMemoryPool = undefined;
    globalStore.__auraDbInitialized = false;
  }
}
