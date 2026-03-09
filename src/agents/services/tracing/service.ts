/**
 * Tracing Service
 * 
 * Core service class that manages all tracing operations.
 * Provides a clean, organized interface for tracing functionality.
 */

import { LangfuseClient } from './client';
import { GraphWrapper } from './wrappers/graph';
import { NodeWrapper } from './wrappers/node';
import { FunctionWrapper } from './wrappers/function';
import { ClassWrapper } from './wrappers/class';
import { LLMWrapper, type WrappableAgent } from './wrappers/llm';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import type {
  TracingConfig,
  GraphTracingOptions,
  TraceContext,
  MethodTracingConfig,
  NodeTracingConfig,
  AgentTracingOptions,
  TracedAgent,
  AnyGraph,
  NodeFunction,
  UtilFunction,
  WrappedFunction,
  Trace,
  Span,
  TraceParent,
} from './types';

export class TracingService {
  private client: LangfuseClient;
  private graphWrapper: GraphWrapper;
  private nodeWrapper: NodeWrapper;
  private functionWrapper: FunctionWrapper;
  private classWrapper: ClassWrapper;
  private llmWrapper: LLMWrapper;
  private initialized: boolean = false;

  constructor(config?: TracingConfig) {
    this.client = new LangfuseClient();
    this.graphWrapper = new GraphWrapper(this.client);
    this.nodeWrapper = new NodeWrapper(this.client);
    this.functionWrapper = new FunctionWrapper(this.client);
    this.classWrapper = new ClassWrapper(this.client);
    this.llmWrapper = new LLMWrapper(this.client);
    
    // Auto-initialize if config provided
    if (config) {
      this.initialize(config);
    } else {
      // Auto-initialize from environment
      this.initialize();
    }
  }

  /**
   * Initialize the tracing service
   */
  initialize(config?: TracingConfig): void {
    this.client.initialize(config);
    this.initialized = true;
  }

  /**
   * Check if tracing is available
   */
  isAvailable(): boolean {
    return this.client.isAvailable();
  }

  /**
   * Shutdown the tracing service
   */
  async shutdown(): Promise<void> {
    await this.client.shutdown();
    this.initialized = false;
  }

  /**
   * Flush pending traces
   */
  async flush(): Promise<void> {
    await this.client.flush();
  }

  // ============================================================================
  // GRAPH OPERATIONS
  // ============================================================================

  traceGraphInvoke<TInput, TOutput>(
    graph: AnyGraph,
    input: TInput,
    options: GraphTracingOptions
  ): Promise<TOutput> {
    return this.graphWrapper.traceInvoke(graph, input, options);
  }

  traceGraphStream<TInput>(
    graph: AnyGraph,
    input: TInput,
    options: GraphTracingOptions
  ): AsyncGenerator<unknown, void, unknown> {
    return this.graphWrapper.traceStream(graph, input, options);
  }

  // ============================================================================
  // WRAPPERS
  // ============================================================================

  traceNode<TState, TReturn>(
    nodeFn: NodeFunction<TState, TReturn>,
    nodeName: string,
    config?: NodeTracingConfig
  ): NodeFunction<TState, TReturn> {
    return this.nodeWrapper.wrap(nodeFn, nodeName, config);
  }

  traceFunction<TArgs extends unknown[], TReturn>(
    utilFn: UtilFunction<TArgs, TReturn>,
    spanName: string | ((...args: TArgs) => string),
    getMetadata?: (...args: TArgs) => Record<string, unknown>,
    getResultMetadata?: (result: TReturn) => Record<string, unknown>
  ): WrappedFunction<TArgs, TReturn> {
    return this.functionWrapper.wrap(utilFn, spanName, getMetadata, getResultMetadata);
  }

  traceClass<T extends object>(
    instance: T,
    traceContext: TraceContext,
    methodConfig?: MethodTracingConfig,
    initialConfig?: LangGraphRunnableConfig
  ): T {
    return this.classWrapper.wrap(instance, traceContext, methodConfig, initialConfig);
  }

  /**
   * Wrap an existing agent with tracing
   */
  traceAgent(
    agent: WrappableAgent,
    options?: AgentTracingOptions
  ): TracedAgent {
    return this.llmWrapper.wrap(agent, options);
  }

  // ============================================================================
  // LOW-LEVEL OPERATIONS
  // ============================================================================

  createTrace(
    name: string,
    sessionId: string,
    input?: unknown,
    metadata?: Record<string, unknown>
  ): Trace {
    return this.client.createTrace(name, sessionId, input, metadata);
  }

  getOrCreateTrace(
    name: string,
    sessionId: string,
    input?: unknown,
    metadata?: Record<string, unknown>
  ): Trace {
    return this.client.getOrCreateTrace(name, sessionId, input, metadata);
  }

  createSpan(
    parent: TraceParent,
    name: string,
    input?: unknown,
    metadata?: Record<string, unknown>
  ): Span {
    return this.client.createSpan(parent, name, input, metadata);
  }

  createLangfuseHandler(options: {
    sessionId?: string;
    userId?: string;
    metadata?: Record<string, unknown>;
  } = {}) {
    return this.client.createLangfuseHandler(options);
  }
}

// ============================================================================
// SINGLETON INSTANCE
// ============================================================================

let globalService: TracingService | null = null;

/**
 * Get or create the global tracing service instance
 */
export function getTracingService(): TracingService {
  if (!globalService) {
    // Auto-initialize from environment
    globalService = new TracingService({
      secretKey: process.env.LANGFUSE_SECRET_KEY,
      publicKey: process.env.LANGFUSE_PUBLIC_KEY,
      baseUrl: process.env.LANGFUSE_BASE_URL,
      enabled: process.env.ENABLE_TRACING === 'true' || 
               process.env.NODE_ENV === 'production',
      environment: process.env.LANGFUSE_ENVIRONMENT || process.env.NODE_ENV,
    });
  }
  return globalService;
}

/**
 * Set a custom tracing service instance (for testing)
 */
export function setTracingService(service: TracingService): void {
  globalService = service;
}

/**
 * Reset the global service (for testing)
 */
export function resetTracingService(): void {
  if (globalService) {
    globalService.shutdown().catch(console.error);
  }
  globalService = null;
}

