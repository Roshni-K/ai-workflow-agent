/**
 * Node Tracing Wrapper
 * 
 * Automatically wraps LangGraph node functions with tracing.
 */

import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import type { NodeFunction, NodeTracingConfig } from '../types';
import type { LangfuseClient } from '../client';
import { NODE_TRACING_CONFIG } from '../config/nodes';
import { extractTraceFromConfig } from '../helpers/extract';
import { executeWithSpan } from '../helpers/execute';
import { SPAN_TYPES } from '../constants';

export class NodeWrapper {
  constructor(private client: LangfuseClient) {}

  /**
   * Wrap a LangGraph node function with automatic tracing
   */
  wrap<TState, TReturn>(
    nodeFn: NodeFunction<TState, TReturn>,
    nodeName: string,
    config?: NodeTracingConfig
  ): NodeFunction<TState, TReturn> {
    const flush = () => this.client.flush();
    
    return async (state: TState, nodeConfig?: LangGraphRunnableConfig): Promise<TReturn> => {
      const { trace } = extractTraceFromConfig(nodeConfig);
      
      if (!trace) {
        return nodeFn(state, nodeConfig);
      }
      
      const nodeTracingConfig = config || NODE_TRACING_CONFIG[nodeName];
      
      if (!nodeTracingConfig) {
        console.warn(`[TracingNode] No config found for node: ${nodeName}`);
        return nodeFn(state, nodeConfig);
      }
      
      const dynamicMetadata = nodeTracingConfig.getMetadata?.(state) || {};
      const metadata = {
        ...nodeTracingConfig.baseMetadata,
        ...dynamicMetadata,
        nodeName,
      };
      
      const nodeSpan = this.client.createSpan(
        trace, 
        nodeTracingConfig.spanName, 
        state, 
        metadata,
        SPAN_TYPES.NODE 
      );
      
      const enhancedConfig: LangGraphRunnableConfig = {
        ...nodeConfig,
        metadata: {
          ...nodeConfig?.metadata,
          langfuseTrace: trace,
          langfuseSpan: nodeSpan,
          nodeState: state,
        },
      };
      
      return executeWithSpan(
        () => nodeFn(state, enhancedConfig),
        nodeSpan,
        flush,
        nodeTracingConfig?.getResultMetadata
      );
    };
  }
}

