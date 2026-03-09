/**
 * GET /api/v0/index/stream/[jobId]
 *
 * Server-Sent Events stream for real-time job updates
 *
 * Example:
 * const eventSource = new EventSource('/api/v0/index/stream/sync-1234567890');
 * eventSource.onmessage = (event) => console.log(JSON.parse(event.data));
 */

import { NextRequest } from 'next/server';
import { getJobTracker } from '@/lib/index-job-tracker';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const tracker = getJobTracker();

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (data: unknown) => {
        const message = `data: ${JSON.stringify(data)}\n\n`;
        controller.enqueue(encoder.encode(message));
      };

      // Poll for job updates every second
      const interval = setInterval(() => {
        const job = tracker.getJob(jobId);

        if (!job) {
          sendEvent({ error: 'Job not found' });
          clearInterval(interval);
          controller.close();
          return;
        }

        sendEvent({
          jobId: job.jobId,
          status: job.status,
          result: job.result,
          error: job.error,
          startedAt: job.startedAt,
          completedAt: job.completedAt,
          durationMs: job.completedAt
            ? job.completedAt.getTime() - job.startedAt.getTime()
            : Date.now() - job.startedAt.getTime(),
          progressEvents: job.progressEvents || [],
        });

        // Close stream when job is completed or failed
        if (job.status === 'completed' || job.status === 'failed') {
          clearInterval(interval);
          controller.close();
        }
      }, 1000);

      // Clean up on client disconnect
      request.signal.addEventListener('abort', () => {
        clearInterval(interval);
        controller.close();
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
}
