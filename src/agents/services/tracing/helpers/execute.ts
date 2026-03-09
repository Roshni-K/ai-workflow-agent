/**
 * Execution Helpers
 * 
 * Common logic for executing functions with tracing spans.
 */

import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import type { Span, SpanOptionsInternal, TracingDependencies } from '../types';
import { extractTraceFromConfig } from './extract';

/**
 * Execute a function with an existing span
 * 
 * Common logic for:
 * - Executing function
 * - Ending span (success/error)
 * - Flushing traces
 * 
 * @param executeFn - Function to execute
 * @param span - Existing span to end after execution
 * @param flushFn - Function to flush traces
 * @returns Result of execution
 */
/**
 * Check if error is from LangGraph interrupt (human feedback pause)
 * Simple check: if error name/message indicates interrupt, don't mark as ERROR
 */
function isInterruptError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  // Check error name - LangGraph throws GraphInterrupt
  const errorName = error.name || error.constructor?.name || '';
  if (errorName.includes('Interrupt')) {
    return true;
  }

  // Check error message as fallback
  const message = error.message?.toLowerCase() || '';
  if (message.includes('interrupt') && !message.includes('outside the context')) {
    return true;
  }

  return false;
}

export async function executeWithSpan<TReturn>(
  executeFn: () => Promise<TReturn> | TReturn,
  span: Span,
  flushFn: () => Promise<void>,
  getResultMetadata?: (result: TReturn) => Record<string, unknown>
): Promise<TReturn> {
  try {
    const result = await executeFn();

    // Extract metadata after execution (if extractor provided)
    let resultMetadata: Record<string, unknown> | undefined;
    if (getResultMetadata) {
      try {
        const extracted = getResultMetadata(result);
        // Validate and sanitize metadata - only include if it's a valid object
        if (extracted && typeof extracted === 'object' && !Array.isArray(extracted)) {
          // Filter out undefined/null values and ensure all values are serializable
          const sanitized: Record<string, unknown> = {};
          for (const [key, value] of Object.entries(extracted)) {
            // Skip undefined, null, functions, and symbols (non-serializable)
            if (value !== undefined && value !== null && typeof value !== 'function' && typeof value !== 'symbol') {
              sanitized[key] = value;
            }
          }
          if (Object.keys(sanitized).length > 0) {
            resultMetadata = sanitized;
          }
        }
      } catch (error) {
        // Silently fail metadata extraction - don't break the node
        console.warn('[Tracing] Failed to extract result metadata:', error);
      }
    }

    span.end({
      output: result,
      ...(resultMetadata && { metadata: resultMetadata }),
    });
    await flushFn();

    return result;
  } catch (error) {
    // Check if this is a LangGraph interrupt (not a real error)
    if (isInterruptError(error)) {
      span.end({
        output: null,
        statusMessage: 'Interrupted for human approval',
        // Don't set level: 'ERROR' for interrupts
      });
      await flushFn();
      throw error;
    }

    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    span.end({
      output: null,
      level: 'ERROR',
      statusMessage: errorMessage,
    });
    await flushFn();

    throw error;
  }
}

/**
 * Execute a function with automatic tracing (creates span automatically)
 * 
 * Common logic for:
 * - Creating span
 * - Executing function
 * - Ending span (success/error)
 * - Flushing traces
 * 
 * @param executeFn - Function to execute
 * @param spanOptions - Options for span creation
 * @param config - LangGraph config (optional)
 * @param deps - Tracing dependencies (createSpan, flush, isAvailable)
 * @returns Result of execution
 */
export async function executeWithTracing<TReturn>(
  executeFn: () => Promise<TReturn> | TReturn,
  spanOptions: SpanOptionsInternal,
  config: LangGraphRunnableConfig | undefined,
  deps: TracingDependencies
): Promise<TReturn> {
  // If tracing not available, execute without tracing
  if (!deps.isAvailable()) {
    const result = executeFn();
    return result instanceof Promise ? result : Promise.resolve(result);
  }

  // Extract parent from options or config
  const parent = spanOptions.parent || extractTraceFromConfig(config).parent;

  if (!parent) {
    const result = executeFn();
    return result instanceof Promise ? result : Promise.resolve(result);
  }

  const span = deps.createSpan(
    parent,
    spanOptions.spanName,
    spanOptions.input,
    spanOptions.metadata
  );

  return executeWithSpan(executeFn, span, deps.flush);
}

