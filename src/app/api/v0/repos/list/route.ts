/**
 * GET /api/v0/repos/list
 *
 * Returns all repositories with their current status (ready/indexing/failed).
 * Status is synced from job tracker and persisted to S3-backed registry.
 */

import { NextResponse } from 'next/server';
import { getAllRepos } from '@/lib/repo-registry';
import { getJobTracker } from '@/lib/index-job-tracker';
import { logger } from '@/agents/utils/logger';
import path from 'path';

export async function GET() {
  try {
    // Get persisted repos from S3 registry (source of truth for completed repos)
    const registryRepos = await getAllRepos();

    // Get live job status from job tracker (source of truth for in-flight operations)
    const jobTracker = getJobTracker();
    const allJobs = jobTracker.getAllJobs();

    // Enrich with live job status from in-memory tracker
    const repoMap = new Map(registryRepos.map(r => [r.name, { ...r }]));

    for (const job of allJobs) {
      const repoName = job.repoName || path.basename(job.repoPath);
      const repo = repoMap.get(repoName);

      if (repo && job.status !== 'completed') {
        // Override registry status with live job status
        // 'completed' jobs are already persisted as 'ready' by index-runner.ts
        repo.status = job.status === 'running' ? 'indexing' : 'failed';
        repo.jobId = job.jobId;
      }
    }

    return NextResponse.json({ repos: Array.from(repoMap.values()) });
  } catch (error) {
    logger.error('Error listing repositories', { error });
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
