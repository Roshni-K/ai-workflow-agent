/**
 * LLM Service Types
 */

import type { z } from 'zod';
import type { StructuredTool } from '@langchain/core/tools';
import type { Runnable } from '@langchain/core/runnables';
import type { TraceContext } from '../tracing/types';

/**
 * Options for creating an LLM agent
 */
export type AgentOptions = {
  /** Model identifier (default: LLM_DEFAULTS.MODEL from config.ts) */
  model?: string;

  /** Temperature for response randomness (default: 0.7) */
  temperature?: number;

  /** System prompt to guide agent behavior */
  systemPrompt?: string;

  /** Tools the agent can use */
  tools?: StructuredTool[];

  /** Middleware for intercepting calls */
  middleware?: Runnable[];

  /** Additional LangChain agent configuration */
  agentConfig?: Record<string, unknown>;

  /** Zod schema for structured output (returns parsed object directly) */
  structuredOutput?: z.ZodSchema;

  /** Node name for automatic tracing (if provided, agent will be wrapped with tracing) */
  nodeName?: string;

  /** Optional trace context for tracing */
  traceContext?: TraceContext;
};
