/**
 * Stream Utilities for SSE (Server-Sent Events) Formatting
 *
 * Provides utilities for converting LangGraph async generators to
 * SSE-formatted ReadableStreams for Next.js API routes.
 */

import { STREAM_MODE } from '@/agents/constants/stream-modes';

/**
 * Format a LangGraph chunk as SSE event
 *
 * Handles different chunk formats:
 * - 3-element tuples: [namespace, mode, data] from subgraphs
 * - 2-element tuples: [mode, data] for backwards compatibility
 * - Objects with __interrupt__ markers
 * - Regular chunks
 *
 * @param chunk - Raw chunk from LangGraph stream
 * @param chunkCount - Current chunk number (for logging)
 * @returns SSE-formatted string or null if stream should terminate
 */
function formatSSEChunk(
  chunk: unknown,
  chunkCount: number
): { data: string; terminate: boolean } | null {
  console.log(`[SSE] Chunk #${chunkCount}:`, JSON.stringify(chunk, null, 2));

  // Handle 3-element tuple format: [namespace, mode, data]
  if (Array.isArray(chunk) && chunk.length === 3) {
    const [namespace, mode, data] = chunk;

    if (Array.isArray(namespace)) {
      console.log(`[SSE] 3-element chunk from namespace: ${namespace.join('/')}, mode: ${mode}`);

      if (mode === STREAM_MODE.CUSTOM) {
        console.log(`[SSE] Custom message from ${namespace.join('/')}: ${JSON.stringify(data)}`);
        // If data is a structured status message, send it directly
        // Otherwise wrap it in the legacy { type: 'custom', content: ... } format
        const isStructuredMessage = data && typeof data === 'object' && 'type' in (data as object);
        const payload = isStructuredMessage ? data : { type: 'custom', content: data };
        return {
          data: `data: ${JSON.stringify(payload)}\n\n`,
          terminate: false,
        };
      } else if (mode === STREAM_MODE.UPDATES) {
        // Check for interrupts
        if (data && typeof data === 'object' && '__interrupt__' in data) {
          console.log('[SSE] Interrupt detected! Closing stream.');
          console.log('[SSE] Interrupt data:', JSON.stringify((data as { __interrupt__: unknown }).__interrupt__, null, 2));
          return {
            data: `event: interrupt\ndata: ${JSON.stringify(data)}\n\n`,
            terminate: true,
          };
        }

        return {
          data: `data: ${JSON.stringify(data)}\n\n`,
          terminate: false,
        };
      }
    }
  }

  // Handle 2-element tuple format: [mode, data]
  if (Array.isArray(chunk) && chunk.length === 2) {
    const [first, second] = chunk;

    if (typeof first === 'string') {
      const mode = first;
      const data = second;
      console.log(`[SSE] 2-element chunk, mode: ${mode}`);

      if (mode === STREAM_MODE.CUSTOM) {
        console.log(`[SSE] Custom message: ${JSON.stringify(data)}`);
        // If data is a structured status message, send it directly
        // Otherwise wrap it in the legacy { type: 'custom', content: ... } format
        const isStructuredMessage = data && typeof data === 'object' && 'type' in (data as object);
        const payload = isStructuredMessage ? data : { type: 'custom', content: data };
        return {
          data: `data: ${JSON.stringify(payload)}\n\n`,
          terminate: false,
        };
      } else if (mode === STREAM_MODE.UPDATES) {
        // Check for interrupts
        if (data && typeof data === 'object' && '__interrupt__' in data) {
          console.log('[SSE] Interrupt detected! Closing stream.');
          return {
            data: `event: interrupt\ndata: ${JSON.stringify(data)}\n\n`,
            terminate: true,
          };
        }

        return {
          data: `data: ${JSON.stringify(data)}\n\n`,
          terminate: false,
        };
      }
    }
  }

  // Handle non-tuple chunks with interrupt markers
  if (chunk && typeof chunk === 'object' && '__interrupt__' in chunk) {
    console.log('[SSE] Interrupt detected! Closing stream.');
    console.log('[SSE] Interrupt data:', JSON.stringify((chunk as { __interrupt__: unknown }).__interrupt__, null, 2));
    return {
      data: `event: interrupt\ndata: ${JSON.stringify(chunk)}\n\n`,
      terminate: true,
    };
  }

  // Regular chunk - send as-is
  return {
    data: `data: ${JSON.stringify(chunk)}\n\n`,
    terminate: false,
  };
}

/**
 * Convert an async generator to an SSE-formatted ReadableStream
 *
 * This is the main utility function for API routes. It takes an async
 * generator (like streamQuery) and returns a ReadableStream ready to
 * be sent as an HTTP response.
 *
 * @param generator - Async generator yielding LangGraph chunks
 * @returns ReadableStream formatted as SSE
 *
 * @example
 * ```typescript
 * const stream = createSSEStream(streamQuery(query, threadId));
 * return new Response(stream, {
 *   headers: {
 *     'Content-Type': 'text/event-stream',
 *     'Cache-Control': 'no-cache',
 *     Connection: 'keep-alive',
 *   },
 * });
 * ```
 */
export function createSSEStream(generator: AsyncGenerator<unknown>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let chunkCount = 0;
  let closed = false;

  function safeEnqueue(controller: ReadableStreamDefaultController<Uint8Array>, data: string) {
    if (closed) return;
    try {
      controller.enqueue(encoder.encode(data));
    } catch (err) {
      console.warn('[SSE] Failed to enqueue (stream may be closed):', err);
    }
  }

  function safeClose(controller: ReadableStreamDefaultController<Uint8Array>) {
    if (closed) return;
    closed = true;
    try {
      controller.close();
    } catch (err) {
      console.warn('[SSE] Failed to close stream:', err);
    }
  }

  return new ReadableStream({
    async start(controller) {
      try {
        for await (const chunk of generator) {
          if (closed) break;

          chunkCount++;
          const result = formatSSEChunk(chunk, chunkCount);

          if (!result) {
            continue;
          }

          safeEnqueue(controller, result.data);

          if (result.terminate) {
            safeClose(controller);
            return;
          }
        }

        console.log(`[SSE] Stream completed normally. Total chunks: ${chunkCount}`);
        safeEnqueue(controller, 'data: [DONE]\n\n');
        safeClose(controller);
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : 'Unknown error';
        console.error('[SSE] Stream error:', error);
        safeEnqueue(controller, `data: ${JSON.stringify({ error: errorMsg })}\n\n`);
        safeClose(controller);
      }
    },
  });
}
