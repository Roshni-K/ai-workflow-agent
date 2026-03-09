/**
 * NODE 3: expandContext
 *
 * cm.buildQAContext full mode
 * add more retrievers
 * Output: contextBundle, confidence, timestamp
 */

import type { QAStateType } from '@/agents/graphs/qa/state';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { QA_CONFIG } from '@/agents/config';
import { retrieveQAContext } from './helpers';

/**
 * Expand context when initial confidence is low
 *
 * Uses full mode with more aggressive search:
 * - Retrieves more documents (30 vs 15)
 * - Uses slightly lower trust scores to include more results
 *
 * State updates:
 * - contextBundle: Expanded code snippets (replaces previous)
 * - confidence: Updated confidence score after expansion
 * - timestamp: When expanded context was built
 */
export async function expandContextNode(
  state: QAStateType,
  config?: LangGraphRunnableConfig
): Promise<Partial<QAStateType>> {
  console.log(
    `[QA Node] expandContext: Expanding context due to low confidence (${state.confidence.toFixed(2)})`
  );

  return retrieveQAContext(
    state,
    {
      tokenBudget: QA_CONFIG.EXPANDED.TOKEN_BUDGET,
      latencyMs: QA_CONFIG.EXPANDED.LATENCY_MS,
      baseConfidence: QA_CONFIG.EXPANDED.CONFIDENCE,
      fullMode: true,
    },
    'expandContext',
    config
  );
}
