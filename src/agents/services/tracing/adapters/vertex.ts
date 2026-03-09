/**
 * Vertex AI Operations Tracing Adapter
 * 
 * Utilities to add tracing to Vertex AI vector search and other Google Cloud operations.
 */

import type { TraceContext, Span } from '../types';
import type { LangfuseClient } from '../client';
import { createVertexSpanName } from '../constants';
import { executeWithSpan } from '../helpers/execute';

/**
 * Wrapper for Vertex AI vector search operations
 */
export class TracedVertexOperations {
  constructor(
    private traceContext: TraceContext = {},
    private client: LangfuseClient
  ) {}

  /**
   * Trace vector search operations with proper span handling
   * Uses provided trace if available, otherwise creates a new trace
   * Returns no-op if tracing is disabled
   */
  async traceVectorSearch<T>(
    operation: string,
    input: unknown,
    searchFn: () => Promise<T>
  ): Promise<T> {
    return this.executeWithTracing(
      operation,
      input,
      searchFn,
      'vector-search'
    );
  }

  /**
   * Trace embedding operations
   * Uses provided trace if available, otherwise creates a new trace
   * Returns no-op if tracing is disabled
   */
  async traceEmbedding<T>(
    input: unknown,
    embeddingFn: () => Promise<T>
  ): Promise<T> {
    return this.executeWithTracing(
      'embedding',
      input,
      embeddingFn,
      'embedding'
    );
  }

  /**
   * Trace any Vertex AI operation
   * Uses provided trace if available, otherwise creates a new trace
   * Returns no-op if tracing is disabled
   */
  async traceOperation<T>(
    operationName: string,
    input: unknown,
    operationFn: () => Promise<T>
  ): Promise<T> {
    return this.executeWithTracing(
      operationName,
      input,
      operationFn,
      'operation'
    );
  }

  // ============================================================================
  // PRIVATE METHODS
  // ============================================================================

  /**
   * Common implementation for tracing Vertex AI operations
   */
  private async executeWithTracing<T>(
    operationName: string,
    input: unknown,
    operationFn: () => Promise<T>,
    operationType: 'vector-search' | 'embedding' | 'operation'
  ): Promise<T> {
    const flush = () => this.client.flush();
    
    // If tracing is disabled, just execute the function
    if (!this.client.isAvailable()) {
      return operationFn();
    }

    // Use provided trace/span from context - should come from parent node span
    // Only create new trace if absolutely no trace context provided (fallback)
    const trace = this.traceContext.trace;
    let span: Span;

    if (!trace) {
      console.warn(`[VertexTracing] No trace provided for ${operationName}, creating fallback trace`);
      // Fallback: create trace only if no trace at all
      const fallbackTrace = this.client.createTrace(
        createVertexSpanName(operationName),
        this.traceContext.sessionId || '',
        input,
        {  
          operation: operationType,
          sessionId: this.traceContext.sessionId,
          ...this.traceContext.metadata 
        }
      );
      span = this.client.createSpan(fallbackTrace, createVertexSpanName(operationName), input, {
        operation: operationType,
        ...this.traceContext.metadata
      });
    } else {
      // Use existing trace - create span under it
      span = this.client.createSpan(trace, createVertexSpanName(operationName), input, {
        operation: operationType,
        sessionId: this.traceContext.sessionId,
        ...this.traceContext.metadata
      });
    }
    
    return executeWithSpan(
      operationFn,
      span,
      flush
    );
  }
}

/**
 * Factory function to create traced Vertex operations
 */
export function createTracedVertexOperations(
  traceContext: TraceContext = {},
  client: LangfuseClient
): TracedVertexOperations {
  return new TracedVertexOperations(traceContext, client);
}

