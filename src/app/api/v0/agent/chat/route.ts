/**
 * Next.js API Route: Agent Chat
 *
 * This route integrates with the LangGraph backend to provide
 * Server-Sent Events (SSE) streaming for agent conversations.
 */

import { NextRequest } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/options';
import { streamQuery } from '@/agents/graphs/router';
import { createSSEStream } from '@/agents/utils/stream-utils';
import { ensureRepoAvailable } from '@/lib/auto-clone-helper';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/v0/agent/chat
 *
 * Streams agent responses using Server-Sent Events
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { query, threadId, selectedRepo } = body;

    console.log('[CHAT] Request received:', { query, threadId, selectedRepo });

    if (!query) {
      return new Response(JSON.stringify({ error: 'Query is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const actualThreadId = threadId || `thread_${Date.now()}`;
    console.log('[CHAT] Using threadId:', actualThreadId);

    // Ensure repository is available - trigger background clone if needed
    const repoStatus = await ensureRepoAvailable(selectedRepo);
    console.log('[CHAT] Repo status:', { selectedRepo, ...repoStatus });

    if (!repoStatus.available && repoStatus.cloning) {
      console.log('[CHAT] Repository is being cloned in background:', selectedRepo);
      // Continue with query - user will see message about cloning in progress
    }

    // Retrieve GitHub access token from session (set during OAuth login)
    const session = await getServerSession(authOptions);
    const githubToken = session?.accessToken;
    console.log('[CHAT] Session:', { hasToken: !!githubToken, user: session?.user?.name });

    // Create SSE stream from LangGraph query, passing GitHub token and selectedRepo
    const stream = createSSEStream(streamQuery(query, actualThreadId, { selectedRepo, githubToken }));

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      },
    });
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    return new Response(JSON.stringify({ error: errorMsg }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
