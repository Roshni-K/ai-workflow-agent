/**
 * POST /api/v0/index/full
 *
 * Full re-index - ignores incremental state and indexes all files
 * Requires repoPath in request body (multi-repo support)
 *
 * Example:
 * curl -X POST http://localhost:3000/api/v0/index/full \
 *   -H "Content-Type: application/json" \
 *   -d '{"repoPath": ".aura/repos/owner-repo"}'
 */

import { NextRequest, NextResponse } from 'next/server';
import { getJobTracker } from '@/lib/index-job-tracker';
import { runIndexJob } from '@/lib/index-runner';
import { logger } from '@/agents/utils/logger';

export async function POST(request: NextRequest) {
  try {
    const tracker = getJobTracker();

    // Prevent concurrent indexing jobs
    if (tracker.isJobRunning()) {
      return NextResponse.json(
        {
          error: 'Indexing job already in progress',
          jobId: tracker.getCurrentJobId(),
        },
        { status: 409 }
      );
    }

    // Get repoPath from request body (required for multi-repo)
    const body = await request.json().catch(() => ({}));
    const { repoPath } = body;

    if (!repoPath) {
      return NextResponse.json(
        { error: 'Repository path is required. Please provide repoPath in request body.' },
        { status: 400 }
      );
    }

    const repoName = repoPath.split('/').pop() || 'unknown';
    logger.info('Indexing repository', { repoPath, repoName });

    const jobId = `full-${Date.now()}`;
    tracker.createJob(jobId, repoPath);

    // Run full reindex in background
    runIndexJob(jobId, repoPath, true).catch((error) => {
      logger.error('Background full reindex job failed', { error, jobId });
    });

    return NextResponse.json({
      jobId,
      message: 'Full re-index started',
      statusEndpoint: `/api/v0/index/status/${jobId}`,
    });
  } catch (error) {
    logger.error('Error starting full index job', { error });
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
