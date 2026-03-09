/**
 * Class Instance Tracing Wrapper
 * 
 * Wraps class instances with automatic tracing for all methods.
 */

import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import type { TraceContext, MethodTracingConfig, Span } from '../types';
import type { LangfuseClient } from '../client';
import { createTracedVertexOperations } from '../adapters/vertex';
import { extractTraceFromConfig } from '../helpers/extract';

export class ClassWrapper {
  constructor(private client: LangfuseClient) {}

  /**
   * Wrap a class instance with automatic tracing
   */
  wrap<T extends object>(
    instance: T,
    traceContext: TraceContext,
    methodConfig?: MethodTracingConfig,
    initialConfig?: LangGraphRunnableConfig
  ): T {
    const client = this.client;
    
    // Extract trace from initialConfig if provided and not already in traceContext
    let effectiveTraceContext = traceContext;
    if (initialConfig && !traceContext.trace) {
      const { trace, parentSpan } = extractTraceFromConfig(initialConfig);
      effectiveTraceContext = {
        ...traceContext,
        trace: trace || traceContext.trace,
        parentSpan: parentSpan || traceContext.parentSpan,
      };
    }
    
    return new Proxy(instance, {
      get: (target: T, prop: string | symbol) => {
        const original = Reflect.get(target, prop);
        
        // Only wrap functions (methods), skip constructor and non-functions
        if (typeof original !== 'function' || prop === 'constructor') {
          return original;
        }
        
        const methodName = String(prop);
        const config = methodConfig?.[methodName];
        
        return function(...args: unknown[]) {
          // Check if last argument is config (LangGraph pattern)
          const lastArg = args[args.length - 1];
          const hasConfig = lastArg && 
                           typeof lastArg === 'object' && 
                           'metadata' in lastArg &&
                           !Array.isArray(lastArg);
          const configArg = hasConfig ? lastArg as LangGraphRunnableConfig : undefined;
          
          // Extract trace from config if available, otherwise use effectiveTraceContext
          const { trace, parentSpan: extractedParentSpan, parent } = configArg 
            ? extractTraceFromConfig(configArg)
            : { trace: effectiveTraceContext.trace, parentSpan: effectiveTraceContext.parentSpan, parent: effectiveTraceContext.trace || effectiveTraceContext.parentSpan };
          
          // If no trace available, execute without tracing
          if (!trace && !parent) {
            return original.apply(target, args);
          }
          
          // Use vertex tracing only if explicitly configured
          if (config?.useVertexTracing) {
            const operationName = config?.operationName || methodName;
            const metadata = config?.getMetadata ? config.getMetadata(args) : {};
            
            // Determine parentSpan: prefer extracted parentSpan, fallback to parent if it's a Span
            // Check if parent is a Span by checking for 'end' method (Span has end, Trace doesn't)
            const resolvedParentSpan = extractedParentSpan || 
              (parent && 'end' in parent ? parent as Span : undefined);
            
            // Create vertexTracer with updated trace context that includes the extracted trace
            const updatedTraceContext: TraceContext = {
              ...effectiveTraceContext,
              trace: trace || effectiveTraceContext.trace,
              parentSpan: resolvedParentSpan || effectiveTraceContext.parentSpan,
            };
            const vertexTracer = createTracedVertexOperations(updatedTraceContext, client);
            
            return vertexTracer.traceVectorSearch(
              operationName,
              { args, ...metadata },
              () => original.apply(target, args)
            );
          }
          
          // For other methods, just execute (can add generic tracing later)
          return original.apply(target, args);
        };
      },
    });
  }
}

