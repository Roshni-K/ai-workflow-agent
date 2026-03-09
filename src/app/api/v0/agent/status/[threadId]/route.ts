import { NextRequest } from 'next/server';
import { getMainGraph } from '@/agents/graphs/router';
import { createThreadConfig } from '@/agents/services/memory/checkpointer';

export const runtime = 'nodejs';

/**
 * GET /api/v0/agent/status/[threadId]
 *
 * Get agent task status from checkpointer
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ threadId: string }> }
) {
  try {
    const { threadId } = await params;

    // Get the singleton graph instance and thread config
    const mainGraph = await getMainGraph();
    const config = createThreadConfig(threadId);

    // Retrieve state from checkpointer
    const state = await mainGraph?.getState(config);

    if (!state || !state.values) {
      return new Response(
        JSON.stringify({
          threadId,
          exists: false,
          message: 'No state found for this thread',
        }),
        {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    // Extract useful status information
    const stateValues = state.values as {
      phase?: string;
      messages?: unknown[];
      intent?: unknown;
      currentStepIndex?: number;
      totalSteps?: number;
    };

    const hasInterrupt = state.tasks && state.tasks.length > 0;
    const nextNodes = state.next || [];

    return new Response(
      JSON.stringify({
        threadId,
        exists: true,
        phase: stateValues.phase || 'unknown',
        nextNodes,
        hasInterrupt,
        pendingTasksCount: state.tasks?.length || 0,
        messageCount: stateValues.messages?.length || 0,
        currentStep: stateValues.currentStepIndex,
        totalSteps: stateValues.totalSteps,
        metadata: state.metadata,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    console.error('[STATUS] Error retrieving status:', error);

    return new Response(
      JSON.stringify({
        error: errorMsg,
        message: 'Failed to retrieve thread status',
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
}
