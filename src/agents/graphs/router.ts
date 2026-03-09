/**
 * Main Graph Router
 *
 * Composes Q&A and Coding subgraphs with intent-based routing.
 * Uses LangGraph's subgraph composition pattern.
 */

import {
  StateGraph,
  START,
  END,
  type BaseCheckpointSaver,
  MessagesZodState,
  Command,
} from '@langchain/langgraph';
import { z } from 'zod';
import { intentAnalyzerNode } from '@/agents/nodes/shared/intent-analyzer';
import type { IntentAnalyzerState } from '@/agents/services/intent/types';
import { buildQAGraph } from './qa/index';
import { buildCodingGraph } from './coding/index';
import { getCheckpointer } from '@/agents/services/memory/checkpointer';
import type { IntentSpec, QAResult, CodingResult } from '@/agents/types/contracts';
import { resumeFromInterrupt } from '@/agents/utils/graph-utils';
import { DEFAULT_STREAM_MODES } from '@/agents/constants/stream-modes';
import { traceNode, traceGraphInvoke, traceGraphStream } from '@/agents/services/tracing';
import { AnyGraph } from '../services/tracing/types';
import { TRACE_NAMES, NODE_NAMES } from '@/agents/services/tracing/constants';

/**
 * Main Router State Schema
 *
 * Uses Zod with MessagesZodState for Studio chat compatibility
 */
const MainStateSchema = z.object({
  // Messages - use MessagesZodState.shape.messages for Studio chat mode
  messages: MessagesZodState.shape.messages, // ✅ Enables chat mode

  // Input fields
  query: z.string().default(''),
  threadId: z.string().default(''),


  // Repository selection (for multi-repo support) - GitHub URL from dropdown
  selectedRepo: z.string().nullable().default(null),

  // Output from subgraphs
  intent_spec: z.custom<IntentSpec>().optional(),
  result: z.custom<QAResult | CodingResult>().optional().nullable(),
});

// Route function no longer needed - intent analyzer uses Command for direct routing

/**
 * Build Main Graph
 *
 * Composes the complete workflow:
 * START → classifyIntent → [qa | coding] → END
 *
 * @param checkpointer - Optional checkpointer for state persistence.
 *                       If not provided, uses default MemorySaver.
 *                       When using langgraph-cli, checkpointer is auto-provided.
 * Uses interrupt() within IntentAnalyzer for human clarification
 */
export async function buildMainGraph(checkpointer?: BaseCheckpointSaver) {
  // CRITICAL: Always use the same checkpointer instance for state persistence
  // If no checkpointer is provided, use the singleton to ensure state is shared
  const sharedCheckpointer = checkpointer ?? await getCheckpointer();

  console.log(
    '[BUILD_MAIN_GRAPH] Building graph with checkpointer:',
    sharedCheckpointer.constructor.name
  );

  // Build subgraphs with same checkpointer
  const qaGraph = await buildQAGraph(sharedCheckpointer);
  const codingGraph = await buildCodingGraph(sharedCheckpointer);

  // Build main router graph with interrupt() handling clarification
  const graph = new StateGraph(MainStateSchema)
    // Core nodes - intentAnalyzer returns Command, so specify possible destination nodes
    // Explicitly type traceNode to handle Command return type
    .addNode('intentAnalyzer', traceNode<IntentAnalyzerState, Command>(intentAnalyzerNode, NODE_NAMES.INTENT_ANALYZER), { ends: ['qa', 'coding', '__end__'] })

    // Add subgraphs as nodes
    .addNode('qa', qaGraph)
    .addNode('coding', codingGraph)

    // Define routing
    .addEdge(START, 'intentAnalyzer')

    // Intent analyzer uses Command to route directly - no conditional edges needed
    // Routes directly to 'qa' or 'coding' based on intent analysis

    // End connections
    .addEdge('qa', END)
    .addEdge('coding', END);

  return graph.compile({
    checkpointer: sharedCheckpointer,
  });
}

// Import and re-export getMainGraph from instance module
// Must be after buildMainGraph definition to avoid circular dependency
export { getMainGraph } from './instance';

/**
 * Route query to appropriate graph (convenience function)
 *
 * @param query - User's input query
 * @param threadId - Conversation thread ID
 * @returns Graph execution result
 */
export async function routeQuery(query: string, threadId: string) {
  const { getMainGraph } = await import('./instance');
  const mainGraph = await getMainGraph(); // Use singleton
  
  return traceGraphInvoke(
    mainGraph! as AnyGraph,
    { query, threadId, messages: [] },
    {
      threadId,
      traceName: TRACE_NAMES.CHAT_SESSION_START,
      recursionLimit: 100,
      metadata: {
        operation: 'routeQuery',
      },
    }
  );
}

/**
 * Resume query after interrupt
 *
 * @param threadId - Thread ID to resume
 * @param userResponse - User's response to the interrupt
 * @returns Graph execution result
 */
export async function resumeQuery(
  threadId: string,
  userResponse: string | Record<string, unknown>
) {
  const { getMainGraph } = await import('./instance');
  const mainGraph = await getMainGraph(); // Use singleton - CRITICAL for resume to work

  console.log('[RESUME_QUERY] Resuming with value:', userResponse);

  return traceGraphInvoke(
    mainGraph! as AnyGraph,
    resumeFromInterrupt(userResponse),
    {
      threadId,
      traceName: TRACE_NAMES.CHAT_SESSION_RESUMED,
      recursionLimit: 100,
      metadata: {
        operation: 'resumeQuery',
        userResponse,
      },
    }
  );
}

/**
 * Options for streamQuery
 */
export interface StreamQueryOptions {
  /** Repository URL for multi-repo support (GitHub URL from dropdown) */
  selectedRepo?: string | null;
  /** GitHub OAuth access token from user session */
  githubToken?: string;
}

/**
 * Stream query execution
 *
 * Returns async generator for real-time updates
 *
 * @param query - User's input query
 * @param threadId - Conversation thread ID
 */
export async function* streamQuery(
  query: string,
  threadId: string,
  options: StreamQueryOptions = {}
) {
  const { getMainGraph } = await import('./instance');
  const mainGraph = (await getMainGraph())!; // Use singleton - CRITICAL for resume to work

  const { selectedRepo = null, githubToken } = options;

  console.log('[STREAM_QUERY] Starting stream for query:', query);
  console.log('[STREAM_QUERY] Thread ID:', threadId);
  console.log('[STREAM_QUERY] Repository (selectedRepo):', selectedRepo);
  console.log('[STREAM_QUERY] GitHub token present:', !!githubToken);
  console.log('[STREAM_QUERY] Passing to graph:', { query, threadId, selectedRepo });

  try {
    // Use traceGraphStream for automatic tracing
    // Custom interrupt detection logic is preserved
    for await (const chunk of traceGraphStream(
      mainGraph as unknown as AnyGraph,
      { query, threadId, messages: [], selectedRepo },
      {
        threadId,
        traceName: TRACE_NAMES.CHAT_SESSION_START,
        metadata: {
          operation: 'streamQuery',
        },
        config: {
          configurable: {
            thread_id: threadId,
            github_token: githubToken,
          },
        },
        streamMode: DEFAULT_STREAM_MODES,
        subgraphs: true, // Enable streaming from subgraphs (coding/qa nodes)
        recursionLimit: 100,
        onInterrupt: (_trace) => {
          console.log('[STREAM_QUERY] ⚠️ Interrupt detected', _trace);
        },
      }
    )) {
      console.log('[STREAM_QUERY] Yielding chunk:', JSON.stringify(chunk, null, 2));
      console.log('[STREAM_QUERY] Chunk is array?', Array.isArray(chunk));
      console.log('[STREAM_QUERY] Chunk type:', typeof chunk);

      // Check for interrupts in regular format
      if (chunk && typeof chunk === 'object' && '__interrupt__' in chunk) {
        console.log('[STREAM_QUERY] INTERRUPT DETECTED (regular format)!');
      }

      // Check for interrupts in subgraph tuple format [namespace, data]
      if (Array.isArray(chunk) && chunk.length === 2 && chunk[1]?.__interrupt__) {
        console.log('[STREAM_QUERY] INTERRUPT DETECTED (subgraph format)!');
      }

      yield chunk;
    }

    console.log('[STREAM_QUERY] Stream complete');
  } catch (streamError) {
    // Catch errors from the stream itself and yield error message
    const errorMsg = streamError instanceof Error ? streamError.message : String(streamError);
    console.error('[STREAM_QUERY] Error during stream iteration:', streamError);
    
    // Yield error as a custom message so frontend can display it
    yield ['custom', { type: 'error', content: `Stream error: ${errorMsg}` }];
    
    // Handle incomplete chunked encoding error specifically
    if (streamError instanceof Error && streamError.message.includes('ERR_INCOMPLETE_CHUNKED_ENCODING')) {
      console.log('[STREAM_QUERY] Incomplete chunked encoding detected, ending stream gracefully');
      return; // End the generator gracefully
    }

    // Re-throw other errors
    throw streamError;
  }
}
