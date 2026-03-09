/**
 * POST /api/v0/repos/clone
 *
 * Clone a GitHub repository to .aura/repos/ and automatically trigger full indexing
 *
 * Request body:
 * {
 *   "githubUrl": "https://github.com/owner/repo",
 *   "branch": "main" // optional
 * }
 *
 * Response:
 * {
 *   "success": true,
 *   "repoPath": "/absolute/path/to/.aura/repos/owner-repo-main",
 *   "repoName": "owner-repo-main",
 *   "jobId": "uuid", // indexing job ID
 *   "synced": false // true if repo was already cloned and synced
 * }
 */

import { NextRequest, NextResponse } from 'next/server';
import { cloneRepo, checkGitAvailable } from '@/lib/repo-manager';
import { logger } from '@/agents/utils/logger';
import { getJobTracker } from '@/lib/index-job-tracker';
import { runIndexJob } from '@/lib/index-runner';
import { registerRepo } from '@/lib/repo-registry';
import { randomUUID } from 'crypto';
import { createS3RepoConfigStorage } from '@/agents/services/code-index/storage/s3-repo-config';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { githubUrl, branch } = body;

    if (!githubUrl || typeof githubUrl !== 'string') {
      return NextResponse.json(
        { error: 'githubUrl is required and must be a string' },
        { status: 400 }
      );
    }

    // Validate GitHub URL format
    if (!githubUrl.includes('github.com')) {
      return NextResponse.json(
        { error: 'Only GitHub URLs are supported' },
        { status: 400 }
      );
    }

    // Check if git is available
    const gitAvailable = await checkGitAvailable();
    if (!gitAvailable) {
      return NextResponse.json(
        { error: 'Git is not installed or not available in PATH' },
        { status: 500 }
      );
    }

    logger.info('Cloning repository', { url: githubUrl, branch });

    // Clone the repository
    const result = await cloneRepo(githubUrl, branch);

    if (!result.success) {
      return NextResponse.json(
        { error: result.error || 'Failed to clone repository' },
        { status: 400 }
      );
    }

    // Automatically trigger full indexing for newly added repositories
    const jobId = randomUUID();
    const tracker = getJobTracker();

    logger.info('Triggering automatic full index after clone', {
      repoName: result.repoName,
      repoPath: result.repoPath,
      jobId,
    });

    // Register repo in registry immediately (makes it visible in UI)
    await registerRepo({
      name: result.repoName,
      path: result.repoPath,
      url: githubUrl,
      branch: branch || 'master',
      jobId,
    });

    // Persist to S3 immediately so it survives server restarts
    const repoConfigStorage = createS3RepoConfigStorage();
    if (repoConfigStorage) {
      await repoConfigStorage.markIndexingStarted(
        result.repoName,
        githubUrl,
        branch || 'master',
        jobId
      );
      logger.info('Persisted indexing start to S3 repo-config', { repoName: result.repoName, jobId });
    }

    // Create job with metadata (for restoration after reload)
    tracker.createJob(jobId, result.repoPath, {
      repoName: result.repoName,
      repoUrl: githubUrl,
      repoBranch: branch || 'master',
    });

    // Run indexing in background (don't await)
    runIndexJob(jobId, result.repoPath, true).catch((error) => {
      logger.error('Background indexing failed after clone', {
        jobId,
        repoName: result.repoName,
        error,
      });
    });

    return NextResponse.json({
      success: true,
      repoPath: result.repoPath,
      repoName: result.repoName,
      jobId,
      synced: result.synced || false,
      message: result.synced
        ? 'Repository synced and indexing started'
        : 'Repository cloned and indexing started',
    });
  } catch (error) {
    logger.error('Error cloning repository', { error });
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
