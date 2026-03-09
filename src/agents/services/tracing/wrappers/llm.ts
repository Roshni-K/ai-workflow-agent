/**
 * LLM Agent Tracing Wrapper
 * 
 * Wraps existing LLM agents with automatic tracing capabilities.
 * Independent from agent creation - just wraps what's provided.
 */

import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import type { AgentTracingOptions, TracedAgent } from '../types';
import type { LangfuseClient } from '../client';
import { extractTraceFromConfig } from '../helpers/extract';
import { NODE_TRACING_CONFIG } from '../config/nodes';
import { SPAN_NAMES } from '../constants';
import { inferModelType, extractUsageAndData } from '../helpers/llm-helpers';

// Type for agent that can be wrapped with tracing
// Accepts any object with an invoke method - flexible to handle both structured output and full agents
export type WrappableAgent = {
  invoke: (...args: unknown[]) => Promise<unknown>;
};

export class LLMWrapper {
  constructor(private client: LangfuseClient) {}

  /**
   * Wrap an existing LLM agent with tracing
   * 
   * @param agent - Existing agent (from createLLMAgent or similar)
   * @param options - Tracing options (nodeName, traceContext)
   * @returns Traced agent with same interface
   */
  wrap(
    agent: WrappableAgent,
    options: AgentTracingOptions = {}
  ): TracedAgent {
    const { nodeName, traceContext } = options;
    const client = this.client;
    const flush = () => this.client.flush();

    // Look up LLM span configuration if nodeName provided
    const nodeConfig = nodeName ? NODE_TRACING_CONFIG[nodeName] : undefined;

    return {
      async invoke(input: { messages: unknown[] }, invokeConfig?: LangGraphRunnableConfig) {
        const { trace: configTrace, parentSpan } = extractTraceFromConfig(invokeConfig);
        const trace = configTrace || traceContext?.trace;

        if (!trace) {
          console.warn('[TracedAgent] No trace found in config, skipping tracing');
          const result = await agent.invoke(input, invokeConfig);
          // Still need to extract data even when skipping tracing
          const { actualResult } = extractUsageAndData(result);
          return actualResult;
        }
        
        const spanParent = parentSpan || trace;
        
        // Get generation name and metadata from node config or traceContext
        // Priority: explicit traceContext.traceName > nodeConfig.llmSpanName > fallback
        const state = invokeConfig?.metadata?.nodeState as unknown;
        const generationName = traceContext?.traceName || nodeConfig?.llmSpanName || SPAN_NAMES.LLM_INVOKE;
        const llmMetadata = nodeConfig?.getLLMMetadata?.(state) || traceContext?.metadata || {};
        
        const enhancedMetadata = {
          ...llmMetadata,
          model: inferModelType(nodeName),
        };
        
        const modelName = nodeConfig?.baseMetadata?.model as string | undefined;
        // Generations support usageDetails for proper token tracking
        const generation = client.createGeneration(
          spanParent,
          generationName,
          input,
          enhancedMetadata,
          modelName
        );
        
        try {
          const result = await agent.invoke(input, invokeConfig);
          
          const { usageDetails, actualResult } = extractUsageAndData(result);
          
          let generationMetadata: Record<string, unknown> = {};
          
          if (nodeConfig?.getLLMResultMetadata) {
            generationMetadata = nodeConfig.getLLMResultMetadata(actualResult, state, nodeName);
          }
          
          generation.end({
            output: actualResult,
            usageDetails,
            ...(Object.keys(generationMetadata).length > 0 && { metadata: generationMetadata }),
          });
          
          await flush();
          
          // Return only the data to maintain backward compatibility
          return actualResult;
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : 'Unknown error';
          generation.end({
            output: null,
            level: 'ERROR',
            statusMessage: errorMessage,
          });
          await flush();
          throw error;
        }
      },
    };
  }
}

