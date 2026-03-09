/**
 * Trace Extraction Helpers
 * 
 * Utilities for extracting trace and span information from LangGraph config.
 */

import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import type { Trace, Span, TraceParent } from '../types';

/**
 * Extract trace and span from config
 */
export function extractTraceFromConfig(
  config?: LangGraphRunnableConfig
): { trace?: Trace; parentSpan?: Span; parent?: TraceParent } {
  if (!config) {
    return {};
  }

  const parentSpan = config.metadata?.langfuseSpan as Span | undefined;
  const trace = config.metadata?.langfuseTrace as Trace | undefined;
  const parent: TraceParent | undefined = parentSpan || trace;

  return { trace, parentSpan, parent };
}

