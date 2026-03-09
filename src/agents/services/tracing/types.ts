/**
 * Tracing Service - Type Definitions
 * 
 * Centralized type definitions for the tracing service.
 * All types used across the tracing service are defined here.
 */

import type { LangGraphRunnableConfig } from '@langchain/langgraph';

// ============================================================================
// CONFIGURATION TYPES
// ============================================================================

export interface TracingConfig {
  secretKey?: string;
  publicKey?: string;
  baseUrl?: string;
  enabled?: boolean;
  environment?: string;
}

export interface TraceContext {
  sessionId?: string;
  userId?: string;
  traceName?: string;
  metadata?: Record<string, unknown>;
  trace?: Trace;
  parentSpan?: Span;
}

export interface GraphTracingOptions {
  threadId: string;
  traceName: string;
  metadata?: Record<string, unknown>;
  config?: LangGraphRunnableConfig;
  recursionLimit?: number;
  streamMode?: readonly string[] | string[];
  subgraphs?: boolean;
  onInterrupt?: (trace: Trace) => void;
}

export interface MethodTracingConfig {
  [methodName: string]: {
    operationName?: string;
    useVertexTracing?: boolean;
    getMetadata?: (args: unknown[]) => Record<string, unknown>;
  };
}

export interface NodeTracingConfig {
  spanName: string;
  baseMetadata?: Record<string, unknown>;
  getMetadata?: (state: unknown) => Record<string, unknown>;
  llmSpanName?: string;
  getLLMMetadata?: (state: unknown, nodeState?: unknown) => Record<string, unknown>;
  /**
   * Extract metadata from node result after execution.
   * This metadata is merged with existing span metadata.
   * 
   * @param result - The result returned by the node function
   * @returns Metadata to append to the span
   */
  getResultMetadata?: (result: unknown) => Record<string, unknown>;
  /**
   * Extract metadata from LLM result AFTER execution.
   * This metadata is added to the generation span when it ends.
   * 
   * Timing: AFTER LLM invoke() completes, before generation.end()
   * Use for: validationScore, planStepCount, analysis, validationPassed, etc.
   * 
   * @param result - The result returned by the LLM call
   * @param state - The current node state (for accessing retry counts, feedback, etc.)
   * @param nodeName - The node name for context
   * @returns Metadata to append to the generation span when ending
   */
  getLLMResultMetadata?: (
    result: unknown, 
    state?: unknown, 
    nodeName?: string
  ) => Record<string, unknown>;
}

// ============================================================================
// TRACE/SPAN TYPES
// ============================================================================

export interface Trace {
  update(data: { output?: unknown; metadata?: Record<string, unknown> }): void;
  span(options: SpanOptions): Span;
  generation?(options: GenerationOptions): Generation;
}

export interface Span {
  end(data?: { 
    output?: unknown; 
    level?: string; 
    statusMessage?: string;
    metadata?: Record<string, unknown>; // Add metadata support (like Generation)
  }): void;
  span(options: SpanOptions): Span;
  generation?(options: GenerationOptions): Generation;
}

export interface Generation {
  end(data?: { 
    output?: unknown; 
    level?: string; 
    statusMessage?: string;
    usageDetails?: Record<string, number>;
    metadata?: Record<string, unknown>; // Add metadata support for scores
  }): void;
}

export interface SpanOptions {
  name: string;
  input?: unknown;
  metadata?: Record<string, unknown>;
}

export interface GenerationOptions {
  name: string;
  input?: unknown;
  metadata?: Record<string, unknown>;
  model?: string;
  modelParameters?: Record<string, unknown>;
}

export type TraceParent = Trace | Span;

// Type aliases for backward compatibility
export type LangfuseTrace = Trace;
export type LangfuseSpan = Span;
export type LangfuseParent = TraceParent;

// ============================================================================
// FUNCTION TYPES
// ============================================================================

export type NodeFunction<TState, TReturn = Partial<TState>> = (
  state: TState,
  config?: LangGraphRunnableConfig
) => Promise<TReturn>;

export type UtilFunction<TArgs extends unknown[], TReturn> = (
  ...args: [...TArgs, config?: LangGraphRunnableConfig]
) => Promise<TReturn> | TReturn;

export type WrappedFunction<TArgs extends unknown[], TReturn> = (
  ...args: [...TArgs, config?: LangGraphRunnableConfig]
) => Promise<TReturn>;

/**
 * Generic graph interface for tracing.
 * Accepts any object with optional invoke, stream, and getState methods.
 * 
 * @example
 * ```typescript
 * const graph: AnyGraph = {
 *   invoke: async (input, config) => { ... },
 *   stream: async function* (input, config) { ... }
 * };
 * ```
 */
export type AnyGraph = {
  invoke?: (input: unknown, config?: unknown) => Promise<unknown>;
  stream?: (input: unknown, config?: unknown) => AsyncIterable<unknown> | Promise<AsyncIterable<unknown>>;
  getState?: (config?: unknown) => Promise<{ tasks?: unknown[] }>;
};

/**
 * Options for tracing an existing agent
 * Agent is created separately, this just adds tracing
 */
export interface AgentTracingOptions {
  nodeName?: string;
  
  /**
   * Optional trace context (usually not needed - trace is extracted from config)
   * Only use this if not using traceNode wrapper
   */
  traceContext?: TraceContext;
}

export interface TracedAgent {
  invoke(input: { messages: unknown[] }, config?: LangGraphRunnableConfig): Promise<unknown>;
}

// ============================================================================
// HELPER TYPES
// ============================================================================

export interface SpanOptionsInternal {
  spanName: string;
  input?: unknown;
  metadata?: Record<string, unknown>;
  parent?: TraceParent;
}

/**
 * Dependencies for tracing execution
 * Encapsulates tracing operations to reduce parameter complexity
 */
export interface TracingDependencies {
  createSpan: (parent: TraceParent, name: string, input?: unknown, metadata?: Record<string, unknown>) => Span;
  flush: () => Promise<void>;
  isAvailable: () => boolean;
}

