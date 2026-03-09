/**
 * NODE 1: buildContext
 *
 * Uses context-manager's buildQAContext (via retrieveQAContext helper) to:
 * - Retrieve memory artifacts from PostgreSQL
 * - Load domain-specific vocabulary
 * - Run semantic search via Vertex AI Vector Search (normal mode, 15 results)
 * - Rank snippets by relevance
 * - Apply token budget with smart summarization
 * - Calculate confidence from actual search results
 * - Build formatted QA prompt with system prompt, context, and memories
 *
 * Output: contextBundle, confidence, timestamp
 */

import type { QAStateType } from '@/agents/graphs/qa/state';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { QA_CONFIG } from '@/agents/config';
import { retrieveQAContext } from './helpers';

/**
 * Build initial context for Q&A
 *
 * Uses semantic search and memory recall to gather relevant code snippets.
 * If confidence is low, expandContext node will be called next.
 *
 * State updates:
 * - contextBundle: Retrieved code snippets with metadata
 * - confidence: Search confidence score (0-1)
 * - timestamp: When context was built (for cache invalidation)
 */
export async function buildContextNode(
  state: QAStateType,
  config?: LangGraphRunnableConfig,
): Promise<Partial<QAStateType>> {
  console.log(`[QA Node] buildContext: Building initial context for query`);

  return retrieveQAContext(
    state,
    {
      tokenBudget: QA_CONFIG.INITIAL.TOKEN_BUDGET,
      latencyMs: QA_CONFIG.INITIAL.LATENCY_MS,
      baseConfidence: QA_CONFIG.INITIAL.CONFIDENCE,
      fullMode: false,
    },
    'buildContext',
    config
  );
}
