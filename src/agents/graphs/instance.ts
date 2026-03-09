/**
 * Shared Graph Instance Module
 *
 * CRITICAL: This module creates and exports a singleton graph instance
 * that is shared across all API routes and requests. This is essential
 * for proper interrupt/resume functionality with LangGraph checkpoints.
 *
 * IMPORTANT: Uses globalThis to persist across Next.js module reloads/bundles.
 * Without this, different API routes may get different module instances,
 * breaking the interrupt/resume flow.
 *
 * Uses PostgresSaver checkpointer for database-backed persistence
 * that works across server restarts and multiple pods/instances.
 */

import { buildMainGraph } from './router';

// Use globalThis to ensure singleton survives Next.js bundling
const globalStore = globalThis as unknown as {
  __auraMainGraph?: Awaited<ReturnType<typeof buildMainGraph>>;
  __auraMainGraphPromise?: Promise<Awaited<ReturnType<typeof buildMainGraph>>>;
};

/**
 * Get the shared main graph instance (lazy initialization)
 *
 * @returns Compiled main graph with checkpointer
 */
export async function getMainGraph() {
  if (!globalStore.__auraMainGraph) {
    if (!globalStore.__auraMainGraphPromise) {
      console.log('[GRAPH_INSTANCE] Initializing main graph singleton...');
      globalStore.__auraMainGraphPromise = buildMainGraph().then((graph) => {
        globalStore.__auraMainGraph = graph;
        console.log('[GRAPH_INSTANCE] Main graph singleton created');
        return graph;
      });
    }
    await globalStore.__auraMainGraphPromise;
  }
  return globalStore.__auraMainGraph!;
}
