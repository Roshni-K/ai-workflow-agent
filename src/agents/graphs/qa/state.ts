/**
 * Q&A Subgraph State
 *
 * Defines the state structure for the Q&A workflow using LangGraph Annotation pattern.
 */

import { Annotation } from '@langchain/langgraph';
import type { BaseMessage } from '@langchain/core/messages';
import type { ContextBundle, QAResult } from '@/agents/types/contracts';

/**
 * Q&A State
 *
 * Tracks the state of a Q&A query through the subgraph.
 * Includes messages field for conversation history with automatic message appending.
 */
export const QAState = Annotation.Root({
  // Input
  query: Annotation<string>,
  threadId: Annotation<string>,

  // Messages - conversation history (automatically appended)
  messages: Annotation<BaseMessage[]>({
    reducer: (existing: BaseMessage[], newMessages: BaseMessage[]) => {
      return [...(existing || []), ...newMessages];
    },
    default: () => [],
  }),

  // Repository Selection - GitHub URL from dropdown (passed from router as selectedRepo)
  // Used for multi-repo support: context filtering (currently unused in QA nodes)
  // REQUIRED: Validated in intentAnalyzer before routing to this subgraph
  selectedRepo: Annotation<string | null>({
    reducer: (_, value) => value,
    default: () => null,
  }),

  // Context building
  contextBundle: Annotation<ContextBundle | null>,
  confidence: Annotation<number>,

  // Answer generation
  answer: Annotation<string>,
  citedAnswer: Annotation<string>,
  citationsAdded: Annotation<boolean>({
    reducer: (_, value) => value,
    default: () => false,
  }),

  // Output result (for main router)
  result: Annotation<QAResult | null>({
    reducer: (_, value) => value,
    default: () => null,
  }),

  // Metadata (Unix timestamp in milliseconds)
  timestamp: Annotation<number>,
});

export type QAStateType = typeof QAState.State;
