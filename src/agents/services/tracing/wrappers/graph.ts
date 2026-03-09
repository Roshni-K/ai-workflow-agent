/**
 * Graph Tracing Wrapper
 * 
 * Automatically handles trace creation, execution, and cleanup for LangGraph invocations.
 */

import type { RunnableConfig } from '@langchain/core/runnables';
import type { AnyGraph, GraphTracingOptions } from '../types';
import type { LangfuseClient } from '../client';
import { createThreadConfig } from '@/agents/services/memory/checkpointer';

export class GraphWrapper {
  constructor(private client: LangfuseClient) {}

  /**
   * Trace graph.invoke() operations
   */
  async traceInvoke<TInput, TOutput>(
    graph: AnyGraph,
    input: TInput,
    options: GraphTracingOptions
  ): Promise<TOutput> {
    const flush = () => this.client.flush();
    
    const {
      threadId,
      traceName,
      metadata = {},
      config: baseConfig = {},
      recursionLimit = 100,
    } = options;

    // Get or create trace
    const trace = this.client.getOrCreateTrace(
      traceName,
      threadId,
      input,
      {
        operation: 'graph-invoke',
        ...metadata,
      }
    );

    // Enhance config with trace and thread config
    const config: RunnableConfig = {
      ...createThreadConfig(threadId),
      ...baseConfig,
      recursionLimit,
      metadata: {
        ...baseConfig.metadata,
        langfuseTrace: trace, // Pass trace through config metadata
      },
    };

    try {
      // Execute graph
      if (!graph.invoke) {
        throw new Error('Graph does not have invoke method');
      }
      const result = await (graph.invoke as (input: TInput, config?: RunnableConfig) => Promise<TOutput>)(input, config);

      // Update trace with output
      trace.update({ output: result });
      await flush();

      return result;
    } catch (error) {
      // Update trace with error
      const errorMessage = error instanceof Error ? error.message : String(error);
      trace.update({
        output: null,
        metadata: {
          error: errorMessage,
          level: 'ERROR',
          ...metadata,
        },
      });
      await flush();

      // Re-throw error
      throw error;
    }
  }

  /**
   * Trace graph.stream() operations
   */
  async *traceStream<TInput>(
    graph: AnyGraph,
    input: TInput,
    options: GraphTracingOptions
  ): AsyncGenerator<unknown, void, unknown> {
    const flush = () => this.client.flush();
    
    const {
      threadId,
      traceName,
      metadata = {},
      config: baseConfig = {},
      recursionLimit = 100,
      streamMode,
      subgraphs = false,
      onInterrupt: onInterruptCallback,
    } = options;

    // Get or create trace
    const trace = this.client.getOrCreateTrace(
      traceName,
      threadId,
      input,
      {
        operation: 'graph-stream',
        ...metadata,
      }
    );

    // Enhance config with trace and thread config
    const config: RunnableConfig = {
      ...createThreadConfig(threadId),
      ...baseConfig,
      recursionLimit,
      ...(streamMode && { streamMode }),
      ...(subgraphs && { subgraphs }),
      metadata: {
        ...baseConfig.metadata,
        langfuseTrace: trace, // Pass trace through config metadata
      },
    };

    let lastResult: unknown = null;

    try {
      // Stream graph execution
      if (!graph.stream) {
        throw new Error('Graph does not have stream method');
      }
      // graph.stream() may return a Promise that resolves to an async iterable, or directly an async iterable
      const streamResult = (graph.stream as (input: TInput, config?: RunnableConfig) => unknown)(input, config);
      
      // Handle both Promise<AsyncIterable> and direct AsyncIterable
      const stream = streamResult instanceof Promise 
        ? await streamResult 
        : streamResult;
      
      if (!stream || typeof stream !== 'object' || !(Symbol.asyncIterator in stream)) {
        throw new Error('Graph stream did not return an async iterable');
      }
      
      for await (const chunk of stream as AsyncIterable<unknown>) {
        lastResult = chunk;
        yield chunk;
      }

      // Check for interrupts
      if (!graph.getState) {
        throw new Error('Graph does not have getState method');
      }
      const state = await (graph.getState as (config?: RunnableConfig) => Promise<{ tasks?: unknown[] }>)(config);
      const hasInterrupt = state?.tasks && state.tasks.length > 0;

      if (hasInterrupt) {
        // Interrupt detected - update trace
        trace.update({
          metadata: {
            interrupted: true,
            interruptAt: new Date().toISOString(),
            ...metadata,
          },
        });
        
        // Call interrupt handler if provided
        if (onInterruptCallback) {
          onInterruptCallback(trace);
        }
        
        // Note: Trace will be grouped by sessionId in Langfuse
      } else {
        // Stream completed successfully
        trace.update({ output: lastResult });
      }

      await flush();
    } catch (error) {
      // Update trace with error
      const errorMessage = error instanceof Error ? error.message : String(error);
      trace.update({
        output: null,
        metadata: {
          error: errorMessage,
          level: 'ERROR',
          ...metadata,
        },
      });
      await flush();

      // Handle incomplete chunked encoding error gracefully
      // Check for specific error code if available, fallback to message matching
      const isIncompleteChunkedEncoding = 
        error instanceof Error && 
        (('code' in error && (error as { code?: string }).code === 'ERR_INCOMPLETE_CHUNKED_ENCODING') ||
         error.message.includes('ERR_INCOMPLETE_CHUNKED_ENCODING'));
      
      if (isIncompleteChunkedEncoding) {
        console.log('[Tracing] Incomplete chunked encoding detected, ending stream gracefully');
        return;
      }

      // Re-throw other errors
      throw error;
    }
  }
}

