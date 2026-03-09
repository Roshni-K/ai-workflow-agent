/**
 * Langfuse Client
 * 
 * Class-based wrapper for Langfuse client with graceful initialization.
 * Provides no-op fallbacks when tracing is disabled.
 */

import 'dotenv/config';
import { Langfuse } from "langfuse";
import { CallbackHandler } from "@langfuse/langchain";
import type { TracingConfig, Trace, Span, Generation, TraceParent } from './types';
import { formatName, SPAN_TYPES, type SpanType } from './constants';

// No-op implementations
class NoOpTrace implements Trace {
  update(_data: unknown): void {}
  span(_options: unknown): Span {
    return new NoOpSpan();
  }
  generation?(_options: unknown): Generation {
    return new NoOpGeneration();
  }
}

class NoOpSpan implements Span {
  end(_data?: unknown): void {}
  span(_options: unknown): Span {
    return new NoOpSpan();
  }
  generation?(_options: unknown): Generation {
    return new NoOpGeneration();
  }
}

class NoOpGeneration implements Generation {
  end(_data?: unknown): void {}
}

export class LangfuseClient {
  private langfuse: Langfuse | null = null;
  private enabled: boolean = false;
  private initialized: boolean = false;
  private shutdownHandlersSetup: boolean = false;

  /**
   * Initialize the Langfuse client
   */
  initialize(config?: TracingConfig): void {
    if (this.initialized) {
      return;
    }

    try {
      const effectiveConfig = config || this.getConfigFromEnv();
      this.validateConfig(effectiveConfig);
      const shouldEnable = this.shouldEnableTracing(effectiveConfig);

      if (shouldEnable && effectiveConfig.secretKey && effectiveConfig.publicKey) {
        this.langfuse = new Langfuse({
          secretKey: effectiveConfig.secretKey,
          publicKey: effectiveConfig.publicKey,
          baseUrl: effectiveConfig.baseUrl,
          environment: effectiveConfig.environment,
        });
        this.enabled = true;
        this.initialized = true;
        console.log('[Tracing] Langfuse initialized successfully');
        this.setupShutdownHandlers();
      } else {
        this.enabled = false;
        this.initialized = true;
        if (shouldEnable) {
          console.warn('[Tracing] Langfuse credentials not found, tracing disabled');
        } else {
          console.log('[Tracing] Tracing disabled');
        }
      }
    } catch (error) {
      console.warn('[Tracing] Failed to initialize Langfuse:', error);
      this.enabled = false;
      this.initialized = true;
    }
  }

  /**
   * Check if tracing is available and enabled
   */
  isAvailable(): boolean {
    return this.enabled && this.langfuse !== null;
  }

  /**
   * Get the Langfuse client instance (null if not available)
   */
  getClient(): Langfuse | null {
    return this.langfuse;
  }

  /**
   * Gracefully shutdown Langfuse client
   */
  async shutdown(): Promise<void> {
    if (this.langfuse) {
      try {
        await this.langfuse.shutdownAsync();
        console.log('[Tracing] Langfuse shutdown complete');
      } catch (error) {
        console.warn('[Tracing] Error during Langfuse shutdown:', error);
      }
      this.langfuse = null;
      this.enabled = false;
    }
  }

  /**
   * Flush pending traces
   */
  async flush(): Promise<void> {
    if (!this.isAvailable()) {
      return;
    }

    // Capture reference to avoid race conditions
    const client = this.langfuse;
    if (!client) {
      return; // Double-check after isAvailable()
    }

    try {
      await client.flushAsync();
    } catch (error) {
      console.warn('[Tracing] Failed to flush Langfuse traces:', error);
    }
  }

  /**
   * Create a trace
   */
  createTrace(
    name: string,
    sessionId: string,
    input?: unknown,
    metadata?: Record<string, unknown>
  ): Trace {
    if (!this.isAvailable()) {
      return this.createNoOpTrace();
    }

    // Capture reference to avoid race conditions
    const client = this.langfuse;
    if (!client) {
      return this.createNoOpTrace(); // Double-check after isAvailable()
    }

    try {
      // Format name with prefix to prevent conflicts
      const formattedName = formatName(name, 'TRACE');
      
      // Add basic metadata
      const enhancedMetadata: Record<string, unknown> = {
        timestamp: new Date().toISOString(),
        sessionId: sessionId,
        ...metadata,
      };

      const trace = client.trace({ 
        name: formattedName, 
        sessionId, 
        input, 
        metadata: enhancedMetadata 
      });
      console.log(`[Tracing] Created trace: ${formattedName} for session: ${sessionId}`);
      return trace as unknown as Trace;
    } catch (error) {
      console.warn('[Tracing] Failed to create trace, using no-op:', error);
      return this.createNoOpTrace();
    }
  }

  /**
   * Get or create a trace (alias for createTrace - always creates new)
   */
  getOrCreateTrace(
    name: string,
    sessionId: string,
    input?: unknown,
    metadata?: Record<string, unknown>
  ): Trace {
    return this.createTrace(name, sessionId, input, metadata);
  }

  /**
   * Create a span within a trace or another span
   */
  createSpan(
    parent: TraceParent,
    name: string,
    input?: unknown,
    metadata?: Record<string, unknown>,
    spanType: SpanType = SPAN_TYPES.SPAN
  ): Span {
    if (!this.isAvailable()) {
      return this.createNoOpSpan();
    }

    try {
      // Format name with appropriate prefix based on span type
      const formattedName = this.formatSpanNameWithPrefix(name, spanType);

      // Simple metadata with timestamp
      const enhancedMetadata: Record<string, unknown> = {
        timestamp: new Date().toISOString(),
        ...metadata,
      };

      // Type guard for runtime safety
      // Both Trace and Span have span() method, but we need to check at runtime
      if (typeof (parent as Trace).span === 'function') {
        const span = (parent as Trace).span({ name: formattedName, input, metadata: enhancedMetadata });
        return span as unknown as Span;
      }
      
      // If parent is already a Span, it also has span() method
      if (typeof (parent as Span).span === 'function') {
        const span = (parent as Span).span({ name: formattedName, input, metadata: enhancedMetadata });
        return span as unknown as Span;
      }
      
      throw new Error('Invalid parent type: does not have span method');
    } catch (error) {
      console.warn('[Tracing] Failed to create span, using no-op:', error);
      return this.createNoOpSpan();
    }
  }

  /**
   * Create a generation (specialized span for LLM calls) within a trace or span
   */
  createGeneration(
    parent: TraceParent,
    name: string,
    input?: unknown,
    metadata?: Record<string, unknown>,
    model?: string,
    modelParameters?: Record<string, unknown>
  ): Generation {
    if (!this.isAvailable()) {
      return this.createNoOpGeneration();
    }

    try {
      // Format name with LLM prefix
      const formattedName = formatName(name, 'LLM');

      // Enhanced metadata
      const enhancedMetadata: Record<string, unknown> = {
        timestamp: new Date().toISOString(),
        ...metadata,
      };

      const parentWithGeneration = parent as Trace | Span;
      const generation = parentWithGeneration.generation!({
        name: formattedName,
        input,
        metadata: enhancedMetadata,
        model,
        modelParameters,
      });

      return generation as Generation;
    } catch (error) {
      console.warn('[Tracing] Failed to create generation, using no-op:', error);
      return this.createNoOpGeneration();
    }
  }

  /**
   * Create Langfuse callback handler for LangChain integration
   */
  createLangfuseHandler(options: {
    sessionId?: string;
    userId?: string;
    metadata?: Record<string, unknown>;
  } = {}): CallbackHandler | null {
    if (!this.isAvailable()) {
      return null;
    }

    return new CallbackHandler({
      sessionId: options.sessionId,
      userId: options.userId,
    });
  }

  /**
   * Create a no-op trace
   */
  createNoOpTrace(): Trace {
    return new NoOpTrace();
  }

  /**
   * Create a no-op span
   */
  createNoOpSpan(): Span {
    return new NoOpSpan();
  }

  /**
   * Create a no-op generation
   */
  createNoOpGeneration(): Generation {
    return new NoOpGeneration();
  }

  // ============================================================================
  // PRIVATE METHODS
  // ============================================================================

  private getConfigFromEnv(): TracingConfig {
    return {
      secretKey: process.env.LANGFUSE_SECRET_KEY,
      publicKey: process.env.LANGFUSE_PUBLIC_KEY,
      baseUrl: process.env.LANGFUSE_BASE_URL,
      enabled: process.env.ENABLE_TRACING === 'true' || 
               process.env.NODE_ENV === 'production',
      environment: process.env.LANGFUSE_ENVIRONMENT || process.env.NODE_ENV,
    };
  }

  private validateConfig(config: TracingConfig): void {
    // Validate that if one credential is provided, both must be provided
    if (config.secretKey && !config.publicKey) {
      throw new Error('TracingConfig: publicKey is required when secretKey is provided');
    }
    if (config.publicKey && !config.secretKey) {
      throw new Error('TracingConfig: secretKey is required when publicKey is provided');
    }
  }

  private shouldEnableTracing(config: TracingConfig): boolean {
    if (config.enabled !== undefined) {
      return config.enabled;
    }
    const enableTracing = process.env.ENABLE_TRACING;
    const isProduction = process.env.NODE_ENV === 'production';
    return enableTracing === 'true' || (enableTracing === undefined && isProduction);
  }

  private setupShutdownHandlers(): void {
    // Prevent duplicate handler registration
    if (this.shutdownHandlersSetup || typeof process === 'undefined') {
      return;
    }
    
    const handler = () => this.shutdown().catch(console.error);
    process.on('SIGINT', handler);
    process.on('SIGTERM', handler);
    process.on('beforeExit', handler);
    
    this.shutdownHandlersSetup = true;
  }

  /**
   * Format span name with appropriate prefix based on span type
   */
  private formatSpanNameWithPrefix(name: string, spanType: string): string {
    switch (spanType) {
      case SPAN_TYPES.NODE:
        return formatName(name, 'NODE');
      case SPAN_TYPES.LLM:
        return formatName(name, 'LLM');
      case SPAN_TYPES.TOOL:
        return formatName(name, 'TOOL');
      default:
        return formatName(name, 'SPAN');
    }
  }
}

