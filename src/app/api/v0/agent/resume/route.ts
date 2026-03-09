/**
 * Next.js API Route: Agent Resume
 *
 * This route handles resuming interrupted graph executions
 * when human-in-the-loop approval or clarification is provided.
 */

import { NextRequest } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/options';
import { getMainGraph } from '@/agents/graphs/router';
import { createThreadConfig } from '@/agents/services/memory/checkpointer';
import { resumeFromInterrupt } from '@/agents/utils/graph-utils';
import { createSSEStream } from '@/agents/utils/stream-utils';
import { DEFAULT_STREAM_MODES } from '@/agents/constants/stream-modes';
import { traceGraphStream} from '@/agents/services/tracing';
import { AnyGraph } from '@/agents/services/tracing/types';
import { createResumeTraceName } from '@/agents/services/tracing/constants';



export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/v0/agent/resume
 *
 * Resumes an interrupted graph execution with user response
 * Streams the resumed execution using Server-Sent Events
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { threadId, userResponse, interruptReason } = body;

    console.log('[RESUME] Request received:', { threadId, userResponse, interruptReason });

    // Retrieve GitHub access token from session (used by ship node for PR creation)
    const session = await getServerSession(authOptions);
    const githubToken = session?.accessToken;
    console.log('[RESUME] Session:', { hasToken: !!githubToken, user: session?.user?.name });

    // Validate required parameters
    if (!threadId) {
      return new Response(JSON.stringify({ error: 'threadId is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (userResponse === undefined || userResponse === null) {
      return new Response(JSON.stringify({ error: 'userResponse is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Trace name from client-provided interruptReason (set in interrupt payload, echoed on resume)
    const interruptedNode = interruptReason ?? 'unknown';
    const resumeTraceName = createResumeTraceName(interruptedNode);

    // Async generator that yields chunks from resumed graph execution
    async function* streamResume() {
      console.log('[RESUME] Getting singleton graph instance...');
      // CRITICAL: Use getMainGraph() to get the same instance used in initial query
      // This allows the graph to properly match and resume from saved checkpoints
      const mainGraph = await getMainGraph();
      
      // Debug: Check checkpoint state before resuming
      const debugConfig = createThreadConfig(threadId);
      const state = await mainGraph?.getState(debugConfig);
      console.log('[RESUME] Checkpoint state:', {
        hasValues: Object.keys(state?.values || {}).length > 0,
        nextNodes: state?.next,
        taskCount: state?.tasks?.length || 0,
      });

      if (!state?.tasks || state.tasks.length === 0) {
        console.warn('[RESUME] WARNING: No pending tasks found in checkpoint!');
      }

      // Create resume command with user's response
      console.log('[RESUME] Creating resume command with value:', userResponse);
      const resumeCommand = resumeFromInterrupt(userResponse);
      console.log('[RESUME] Resume command:', resumeCommand);

      console.log('[RESUME] Starting stream with resume command...');

      // Use traceGraphStream wrapper for automatic tracing
      // This handles trace creation, config enhancement, error handling, and flushing automatically
      for await (const chunk of traceGraphStream(
        mainGraph! as AnyGraph,
        resumeCommand as Parameters<typeof mainGraph.stream>[0],
        {
          threadId,
          traceName: resumeTraceName,
          metadata: {
            operation: 'resume',
            interruptedNode,
            userResponse,
            resumedAt: new Date().toISOString(),
          },
          config: {
            ...createThreadConfig(threadId),
            configurable: {
              ...createThreadConfig(threadId).configurable,
              github_token: githubToken,
            },
          },
          streamMode: DEFAULT_STREAM_MODES,
          subgraphs: true, // Enable streaming from subgraphs (coding/qa nodes)
          recursionLimit: 100,
        }
      )) {
        yield chunk;
      }
    }

    // Create SSE stream from resume generator
    const stream = createSSEStream(streamResume());

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      },
    });
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    console.error('Resume endpoint error:', error);

    return new Response(JSON.stringify({ error: errorMsg }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
