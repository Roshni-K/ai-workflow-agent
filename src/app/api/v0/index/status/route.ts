/**
 * GET /api/v0/index/status
 *
 * Get repository indexing status and stats
 * Automatically uses the repository from TARGET_ACTIVE_REPOSITORY environment variable
 *
 * Example:
 * curl "http://localhost:3000/api/v0/index/status"
 */

import { NextResponse } from 'next/server';
import { getJobTracker } from '@/lib/index-job-tracker';
import { logger } from '@/agents/utils/logger';
import { ensureActiveRepository } from '@/lib/repo-manager';

export async function GET() {
  try {
    // Resolve repository path from TARGET_ACTIVE_REPOSITORY
    logger.info('Resolving repository path from TARGET_ACTIVE_REPOSITORY');
    const cloneResult = await ensureActiveRepository();

    if (!cloneResult) {
      return NextResponse.json(
        { error: 'No TARGET_ACTIVE_REPOSITORY configured. Please set the environment variable to a GitHub URL.' },
        { status: 400 }
      );
    }

    if (!cloneResult.success) {
      return NextResponse.json(
        { error: `Failed to clone/sync repository: ${cloneResult.error}` },
        { status: 500 }
      );
    }

    const repoPath = cloneResult.repoPath;

    const tracker = getJobTracker();
    const currentJobId = tracker.getCurrentJobId();

    // Get stats from the most recent completed job for this repo
    const completedJobs = tracker.getCompletedJobsForRepo(repoPath);
    const latestJob = completedJobs[0]; // Most recent completed job

    // Default empty stats
    const stats = latestJob?.result || {
      totalFiles: 0,
      filesIndexed: 0,
      chunksCreated: 0,
      duration: 0,
      added: 0,
      modified: 0,
      deleted: 0,
      unchanged: 0,
    };

    // Include current job info if running
    let currentJob = null;
    if (currentJobId) {
      const job = tracker.getJob(currentJobId);
      if (job && job.status === 'running') {
        currentJob = {
          jobId: job.jobId,
          startedAt: job.startedAt,
          durationMs: Date.now() - job.startedAt.getTime(),
        };
      }
    }

    return NextResponse.json({
      repository: repoPath,
      currentJob,
      stats,
    });
  } catch (error) {
    logger.error('Error getting repository status', { error });
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
