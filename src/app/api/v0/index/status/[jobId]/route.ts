/**
 * GET /api/v0/index/status/[jobId]
 *
 * Check the status of a specific indexing job
 *
 * Example:
 * curl http://localhost:3000/api/v0/index/status/sync-1234567890
 */

import { NextResponse } from 'next/server';
import { getJobTracker } from '@/lib/index-job-tracker';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const tracker = getJobTracker();
  const job = tracker.getJob(jobId);

  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 });
  }

  return NextResponse.json({
    jobId: job.jobId,
    status: job.status,
    result: job.result,
    error: job.error,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    durationMs: job.completedAt
      ? job.completedAt.getTime() - job.startedAt.getTime()
      : Date.now() - job.startedAt.getTime(),
  });
}
