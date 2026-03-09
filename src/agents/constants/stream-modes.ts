/**
 * LangGraph Stream Mode Constants
 *
 * Defines all valid stream modes for LangGraph graph execution.
 * These modes control what data is streamed during graph.stream() invocations.
 *
 * @see {@link https://docs.langchain.com/oss/javascript/langgraph/streaming LangGraph Streaming Documentation}
 */

/**
 * Stream mode constants
 *
 * Available modes:
 * - VALUES: Stream the full graph state after each step
 * - UPDATES: Stream only state changes/deltas after each step (most common)
 * - DEBUG: Stream detailed execution events for tracing & debugging
 * - MESSAGES: Stream LLM tokens and metadata from chat model invocations
 * - CHECKPOINTS: Stream checkpoint information
 * - TASKS: Stream task execution details
 * - CUSTOM: Stream custom user-defined data from within nodes/tools
 */
export const STREAM_MODE = {
  VALUES: 'values',
  UPDATES: 'updates',
  DEBUG: 'debug',
  MESSAGES: 'messages',
  CHECKPOINTS: 'checkpoints',
  TASKS: 'tasks',
  CUSTOM: 'custom',
} as const;

/**
 * Type representing valid stream mode values
 */
export type StreamMode = (typeof STREAM_MODE)[keyof typeof STREAM_MODE];

/**
 * Default stream modes used in AURA
 *
 * Combines UPDATES (state changes) and CUSTOM (writer messages from nodes)
 * to provide real-time feedback during graph execution.
 *
 * Usage:
 * ```typescript
 * const stream = await graph.stream(input, {
 *   ...config,
 *   streamMode: DEFAULT_STREAM_MODES,
 * });
 * ```
 */
export const DEFAULT_STREAM_MODES = [STREAM_MODE.UPDATES, STREAM_MODE.CUSTOM] as const;
