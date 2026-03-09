/**
 * Code Indexing API
 *
 * All endpoints automatically use the repository configured in TARGET_ACTIVE_REPOSITORY
 * environment variable. The repository is cloned/synced to .aura/repos/ before indexing.
 *
 * 1. Incremental sync (only indexes changed files):
 *    curl -X POST http://localhost:3000/api/v1/index/sync \
 *      -H "Content-Type: application/json"
 *
 * 2. Full re-index (ignores incremental state):
 *    curl -X POST http://localhost:3000/api/v1/index/full \
 *      -H "Content-Type: application/json"
 *
 * 3. Check job status:
 *    curl http://localhost:3000/api/v1/index/status/sync-1234567890
 *
 * 4. Get repository status (current job + stats):
 *    curl http://localhost:3000/api/v1/index/status
 *
 * 5. Clean vector DB (deletes all embeddings):
 *    curl -X DELETE http://localhost:3000/api/v1/index/clean \
 *      -H "Content-Type: application/json"
 *
 * Note: Set TARGET_ACTIVE_REPOSITORY environment variable to a GitHub URL
 * (e.g., https://github.com/owner/repo) before using these endpoints.
 */

import express from 'express';
import type { Request, Response } from 'express';
import { IndexOrchestrator, type IndexingStats } from '@/agents/services/code-index/orchestrator';
import { VertexVectorStore } from '@/agents/services/code-index/storage/vector-store';
import { VertexEmbeddingService } from '@/agents/services/code-index/embeddings/embedding-service';
import { logger } from '@/agents/utils/logger';
import { ensureActiveRepository } from '@/lib/repo-manager';

export const indexRouter = express.Router();

interface RepoPathBody {
  repoPath?: string;
}

/**
 * Resolve repository path for indexing
 *
 * Strategy:
 * 1. Ensure TARGET_ACTIVE_REPOSITORY is cloned/synced via ensureActiveRepository()
 * 2. Use the cloned repo path from .aura/repos/
 * 3. Ignore any provided repoPath (legacy parameter)
 *
 * This ensures we always work with cloned repos, not local paths
 */
async function resolveRepoPath(): Promise<string> {
  logger.info('Resolving repository path from TARGET_ACTIVE_REPOSITORY');

  // Ensure repository is cloned/synced
  const cloneResult = await ensureActiveRepository();

  if (!cloneResult) {
    throw new Error(
      'No TARGET_ACTIVE_REPOSITORY configured. Please set the environment variable to a GitHub URL.'
    );
  }

  if (!cloneResult.success) {
    throw new Error(`Failed to clone/sync repository: ${cloneResult.error}`);
  }

  logger.info('Repository ready for indexing', {
    repoPath: cloneResult.repoPath,
    repoName: cloneResult.repoName,
    synced: cloneResult.synced,
  });

  return cloneResult.repoPath;
}

interface IndexJobStatus {
  jobId: string;
  status: 'running' | 'completed' | 'failed';
  result?: IndexingStats;
  error?: string;
  startedAt: Date;
  completedAt?: Date;
}

// Simple in-memory job tracking - replace with Redis for production multi-instance deployments
const jobs = new Map<string, IndexJobStatus>();
let currentJobId: string | null = null;

indexRouter.post('/sync', async (req: Request<unknown, unknown, RepoPathBody>, res: Response) => {
  try {
    // Prevent concurrent indexing jobs since they modify the same vector store
    if (currentJobId && jobs.get(currentJobId)?.status === 'running') {
      return res.status(409).json({
        error: 'Indexing job already in progress',
        jobId: currentJobId,
      });
    }

    // Resolve repository path from TARGET_ACTIVE_REPOSITORY
    const repoPath = await resolveRepoPath();

    const jobId = `sync-${Date.now()}`;
    currentJobId = jobId;

    jobs.set(jobId, {
      jobId,
      status: 'running',
      startedAt: new Date(),
    });

    res.json({
      jobId,
      message: 'Incremental sync started',
      statusEndpoint: `/api/v1/index/status/${jobId}`,
      repoPath, // Include resolved path in response
    });

    // Run in background - explicitly void to suppress floating promise warning
    void runIndexJob(jobId, repoPath, false);
  } catch (error) {
    logger.error('Error starting sync job', { error });
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

indexRouter.post('/full', async (req: Request<unknown, unknown, RepoPathBody>, res: Response) => {
  try {
    if (currentJobId && jobs.get(currentJobId)?.status === 'running') {
      return res.status(409).json({
        error: 'Indexing job already in progress',
        jobId: currentJobId,
      });
    }

    // Resolve repository path from TARGET_ACTIVE_REPOSITORY
    const repoPath = await resolveRepoPath();

    const jobId = `full-${Date.now()}`;
    currentJobId = jobId;

    jobs.set(jobId, {
      jobId,
      status: 'running',
      startedAt: new Date(),
    });

    res.json({
      jobId,
      message: 'Full re-index started',
      statusEndpoint: `/api/v1/index/status/${jobId}`,
      repoPath, // Include resolved path in response
    });

    // Run in background - explicitly void to suppress floating promise warning
    void runIndexJob(jobId, repoPath, true);
  } catch (error) {
    logger.error('Error starting full index job', { error });
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

indexRouter.get('/status/:jobId', (req: Request, res: Response) => {
  const job = jobs.get(req.params.jobId as string);

  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }

  res.json({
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
});

indexRouter.get('/status', async (req: Request, res: Response) => {
  try {
    // Resolve repository path from TARGET_ACTIVE_REPOSITORY
    const repoPath = await resolveRepoPath();

    const vectorStore = new VertexVectorStore();
    const embeddingService = new VertexEmbeddingService();
    const orchestrator = new IndexOrchestrator(repoPath, vectorStore, embeddingService);

    const stats = await orchestrator.getStats();

    // Include current job info if running
    let currentJob = null;
    if (currentJobId) {
      const job = jobs.get(currentJobId);
      if (job && job.status === 'running') {
        currentJob = {
          jobId: job.jobId,
          startedAt: job.startedAt,
          durationMs: Date.now() - job.startedAt.getTime(),
        };
      } else {
        currentJobId = null;
      }
    }

    res.json({
      repository: repoPath,
      currentJob,
      stats,
    });
  } catch (error) {
    logger.error('Error getting status', { error });
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

indexRouter.delete('/clean', async (req: Request<unknown, unknown, RepoPathBody>, res: Response) => {
  try {
    // Resolve repository path from TARGET_ACTIVE_REPOSITORY
    const repoPath = await resolveRepoPath();

    const vectorStore = new VertexVectorStore();
    const embeddingService = new VertexEmbeddingService();
    const orchestrator = new IndexOrchestrator(repoPath, vectorStore, embeddingService);

    // Clean the index - deletes all embeddings and clears state
    const result = await orchestrator.cleanIndex();

    res.json({
      message: 'Index cleaned successfully',
      deletedChunks: result.deletedChunks,
      repository: repoPath,
    });
  } catch (error) {
    logger.error('Error cleaning index', { error });
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

async function runIndexJob(
  jobId: string,
  repoPath: string,
  isFullReindex: boolean
): Promise<void> {
  try {
    logger.info(`Starting ${isFullReindex ? 'full' : 'incremental'} index`, { jobId, repoPath });

    const vectorStore = new VertexVectorStore();
    const embeddingService = new VertexEmbeddingService();
    const orchestrator = new IndexOrchestrator(repoPath, vectorStore, embeddingService, jobId);

    const result = isFullReindex
      ? await orchestrator.forceFullReindex()
      : await orchestrator.syncRepository();

    // Update job with success result
    const job = jobs.get(jobId)!;
    job.status = 'completed';
    job.result = result;
    job.completedAt = new Date();

    logger.info(`Indexing job completed`, { jobId, result });

    if (currentJobId === jobId) {
      currentJobId = null;
    }
  } catch (error) {
    logger.error(`Indexing job failed`, { jobId, error });

    // Update job with error
    const job = jobs.get(jobId)!;
    job.status = 'failed';
    job.error = error instanceof Error ? error.message : 'Unknown error';
    job.completedAt = new Date();

    if (currentJobId === jobId) {
      currentJobId = null;
    }
  }
}
