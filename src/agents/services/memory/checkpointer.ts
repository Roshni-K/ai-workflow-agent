/**
 * Graph Checkpointer Configuration
 *
 * Manages LangGraph checkpointers for state persistence.
 *
 * Uses PostgresSaver from @langchain/langgraph-checkpoint-postgres
 * for database-backed persistence that works across server restarts
 * and multiple pods/instances.
 */

import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { getDatabaseUrl } from './db/connection';

// Use globalThis to ensure singleton survives Next.js bundling
const globalStore = globalThis as unknown as {
  __auraCheckpointer?: PostgresSaver;
};

/**
 * Get the configured checkpointer instance (singleton).
 * Must be called with await since setup() is async.
 *
 * @returns Checkpointer for graph compilation
 */
export async function getCheckpointer(): Promise<PostgresSaver> {
  if (!globalStore.__auraCheckpointer) {
    const connectionString = getDatabaseUrl();
    console.log('[CHECKPOINTER] Connection string (masked):', connectionString.replace(/:[^:@]+@/, ':***@'));
    console.log('[CHECKPOINTER] DATABASE_PASSWORD set:', !!process.env.DATABASE_PASSWORD);
    const saver = PostgresSaver.fromConnString(connectionString);
    await saver.setup();
    globalStore.__auraCheckpointer = saver;
    console.log('[CHECKPOINTER] PostgresSaver created and setup complete');
  }

  return globalStore.__auraCheckpointer;
}

/**
 * Helper to create thread configuration
 *
 * @param threadId - Unique thread identifier
 * @returns Config object for graph invocation
 */
export function createThreadConfig(threadId: string) {
  return {
    configurable: {
      thread_id: threadId,
    },
  };
}
