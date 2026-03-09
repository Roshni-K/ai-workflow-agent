/**
 * Tracing Service - Public API
 * 
 * Centralized observability and tracing infrastructure for the agent system.
 * Provides Langfuse integration with graceful error handling.
 * 
 * **Use high-level wrappers for automatic tracing.**
 * 
 * All functions delegate to the global TracingService instance.
 */

import { getTracingService } from './service';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import type {
  GraphTracingOptions,
  MethodTracingConfig,
  NodeTracingConfig,
  AgentTracingOptions,
  TracedAgent,
  TraceContext,
  AnyGraph,
  NodeFunction,
  UtilFunction,
  WrappedFunction,
  LangfuseTrace,
  LangfuseSpan,
  LangfuseParent,
} from './types';

// ============================================================================
// HIGH-LEVEL WRAPPERS (Primary API)
// ============================================================================

/**
 * Graph operations - automatic trace creation and management
 * 
 * @example
 * ```typescript
 * // For graph.invoke()
 * const result = await traceGraphInvoke(graph, input, {
 *   threadId,
 *   traceName: TRACE_NAMES.CHAT_SESSION_START,
 *   metadata: { operation: 'routeQuery' }
 * });
 * 
 * // For graph.stream()
 * for await (const chunk of traceGraphStream(graph, input, {
 *   threadId,
 *   traceName: TRACE_NAMES.CHAT_SESSION_START,
 *   streamMode: ['updates', 'custom'],
 *   subgraphs: true
 * })) {
 *   yield chunk;
 * }
 * ```
 */
export async function traceGraphInvoke<TInput, TOutput>(
  graph: AnyGraph,
  input: TInput,
  options: GraphTracingOptions
): Promise<TOutput> {
  return getTracingService().traceGraphInvoke(graph, input, options);
}

export function traceGraphStream<TInput>(
  graph: AnyGraph,
  input: TInput,
  options: GraphTracingOptions
): AsyncGenerator<unknown, void, unknown> {
  return getTracingService().traceGraphStream(graph, input, options);
}

/**
 * Node functions - automatic span creation for LangGraph nodes
 * 
 * @example
 * ```typescript
 * const tracedNode = traceNode(myNodeFunction, 'nodeName');
 * graph.addNode('myNode', tracedNode);
 * ```
 */
export function traceNode<TState, TReturn>(
  nodeFn: NodeFunction<TState, TReturn>,
  nodeName: string,
  config?: NodeTracingConfig
): NodeFunction<TState, TReturn> {
  return getTracingService().traceNode(nodeFn, nodeName, config);
}

/**
 * Utility functions - automatic span creation for utility functions
 * 
 * @example
 * ```typescript
 * export const myUtility = traceFunction(
 *   async (arg1: string, config?) => { ... },
 *   'operation-name',
 *   (arg1) => ({ arg1 })
 * );
 * ```
 */
export function traceFunction<TArgs extends unknown[], TReturn>(
  utilFn: UtilFunction<TArgs, TReturn>,
  spanName: string | ((...args: TArgs) => string),
  getMetadata?: (...args: TArgs) => Record<string, unknown>,
  getResultMetadata?: (result: TReturn) => Record<string, unknown>
): WrappedFunction<TArgs, TReturn> {
  return getTracingService().traceFunction(utilFn, spanName, getMetadata, getResultMetadata);
}

/**
 * Class instances - automatic method tracing
 * 
 * @example
 * ```typescript
 * const tracedInstance = traceClass(
 *   new MyService(),
 *   { sessionId, metadata },
 *   { methodName: { operationName: 'custom-name' } },
 *   config  // Optional: config with trace will be extracted automatically
 * );
 * ```
 */
export function traceClass<T extends object>(
  instance: T,
  traceContext: TraceContext,
  methodConfig?: MethodTracingConfig,
  initialConfig?: LangGraphRunnableConfig
): T {
  return getTracingService().traceClass(instance, traceContext, methodConfig, initialConfig);
}

/**
 * Wrap an existing LLM agent with tracing
 * 
 * @example
 * ```typescript
 * // Create agent first
 * const agent = createLLMAgent({
 *   systemPrompt: '...',
 *   tools: [...],
 * });
 * 
 * // Then wrap with tracing
 * const tracedAgent = traceAgent(agent, {
 *   nodeName: NODE_NAMES.RESEARCH_CODE
 * });
 * ```
 */
export function traceAgent(
  agent: { invoke: (...args: unknown[]) => Promise<unknown> },
  options?: AgentTracingOptions
): TracedAgent {
  return getTracingService().traceAgent(agent, options);
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Check if tracing is available and enabled
 */
export function isTracingAvailable(): boolean {
  return getTracingService().isAvailable();
}

/**
 * Gracefully shutdown Langfuse client
 */
export async function shutdownLangfuse(): Promise<void> {
  await getTracingService().shutdown();
}

/**
 * Flush pending traces to Langfuse
 * Usually called automatically by wrappers, but can be called manually if needed
 */
export async function flushLangfuse(): Promise<void> {
  await getTracingService().flush();
}

// ============================================================================
// TYPES
// ============================================================================

export type {
  GraphTracingOptions,
  MethodTracingConfig,
  NodeTracingConfig,
  AgentTracingOptions,
  TracedAgent,
  TraceContext,
  LangfuseTrace,
  LangfuseSpan,
  LangfuseParent,
};

// ============================================================================
// CONFIGURATION
// ============================================================================

/**
 * Node tracing configuration registry
 */
export { NODE_TRACING_CONFIG } from './config/nodes';
