/**
 * Function Tracing Wrapper
 * 
 * Automatically traces utility functions that accept config parameter.
 */

import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import type { UtilFunction, WrappedFunction } from '../types';
import type { LangfuseClient } from '../client';
import { extractTraceFromConfig } from '../helpers/extract';
import { executeWithSpan } from '../helpers/execute';
import { SPAN_TYPES } from '../constants';

export class FunctionWrapper {
  constructor(private client: LangfuseClient) {}

  /**
   * Wrap a utility function with automatic tracing
   */
  wrap<TArgs extends unknown[], TReturn>(
    utilFn: UtilFunction<TArgs, TReturn>,
    spanName: string | ((...args: TArgs) => string),
    getMetadata?: (...args: TArgs) => Record<string, unknown>,
    getResultMetadata?: (result: TReturn) => Record<string, unknown>
  ): WrappedFunction<TArgs, TReturn> {
    const flush = () => this.client.flush();
    
    return async (...args: [...TArgs, config?: LangGraphRunnableConfig]): Promise<TReturn> => {
      const configArg = args[args.length - 1] as LangGraphRunnableConfig | undefined;
      const actualArgs = args.slice(0, -1) as TArgs;

      if (!configArg) {
        const result = utilFn(...args);
        return result instanceof Promise ? result : Promise.resolve(result);
      }

      const { trace, parent } = extractTraceFromConfig(configArg);

      if (!parent || !this.client.isAvailable()) {
        const result = utilFn(...args);
        return result instanceof Promise ? result : Promise.resolve(result);
      }

      const finalSpanName = typeof spanName === 'function' 
        ? spanName(...actualArgs)
        : spanName;

      const metadata = {
        ...(getMetadata ? getMetadata(...actualArgs) : {}),
        // Extract sessionId from config if available
        ...(configArg?.configurable?.thread_id ? { sessionId: configArg.configurable.thread_id } : {}),
      };

      const span = this.client.createSpan(
        parent,
        finalSpanName,
        actualArgs,
        metadata,
        SPAN_TYPES.SPAN
      );

      const enhancedConfig: LangGraphRunnableConfig = {
        ...configArg,
        metadata: {
          ...configArg.metadata,
          langfuseTrace: trace,
          langfuseSpan: span,
        },
      };

      const enhancedArgs = [...actualArgs, enhancedConfig] as [...TArgs, LangGraphRunnableConfig];

      return executeWithSpan(
        () => utilFn(...enhancedArgs),
        span,
        flush,
        getResultMetadata
      );
    };
  }
}

