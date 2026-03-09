/**
 * Index Job Runner
 *
 * Shared utility for running indexing jobs in the background
 */

import { IndexOrchestrator } from '@/agents/services/code-index/orchestrator';
import { VertexVectorStore } from '@/agents/services/code-index/storage/vector-store';
import { VertexEmbeddingService } from '@/agents/services/code-index/embeddings/embedding-service';
import { createS3IndexStateStorage } from '@/agents/services/code-index/storage/s3-index-state';
import { createS3RepoConfigStorage } from '@/agents/services/code-index/storage/s3-repo-config';
import { getJobTracker } from '@/lib/index-job-tracker';
import { updateRepoStatus, refreshFromS3 } from '@/lib/repo-registry';
import { logger } from '@/agents/utils/logger';
import path from 'path';

export async function runIndexJob(
  jobId: string,
  repoPath: string,
  isFullReindex: boolean
): Promise<void> {
  const tracker = getJobTracker();

  try {
    logger.info(`Starting ${isFullReindex ? 'full' : 'incremental'} index`, {
      jobId,
      repoPath,
    });

    const vectorStore = new VertexVectorStore();
    const embeddingService = new VertexEmbeddingService();

    // Initialize S3 storage if configured
    let s3Storage;
    try {
      if (process.env.AWS_INDEX_STATE_BUCKET) {
        s3Storage = createS3IndexStateStorage();
        logger.info('S3 index state storage enabled', {
          bucket: process.env.AWS_INDEX_STATE_BUCKET,
          region: process.env.AWS_REGION,
        });
      } else {
        logger.info('S3 index state storage not configured - using local storage only');
      }
    } catch (error) {
      logger.warn('Failed to initialize S3 storage, falling back to local storage', {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined
      });
    }

    const orchestrator = new IndexOrchestrator(
      repoPath,
      vectorStore,
      embeddingService,
      jobId,
      s3Storage
    );

    const result = isFullReindex
      ? await orchestrator.forceFullReindex()
      : await orchestrator.syncRepository();

    tracker.completeJob(jobId, result);
    logger.info('Indexing job completed', { jobId, result });

    // Save repo config to S3 after successful indexing
    try {
      const repoConfigStorage = createS3RepoConfigStorage();
      if (repoConfigStorage) {
        const repoName = path.basename(repoPath);

        try {
          await repoConfigStorage.markIndexingComplete(repoName);
          logger.info('Marked indexing complete in S3', { repoName });

          await refreshFromS3();
          await updateRepoStatus(repoName, 'ready', {
            lastIndexed: new Date().toISOString(),
          });
          logger.info('Repo registry updated to ready status', { repoName });
        } catch (error) {
          logger.warn('Could not mark indexing complete in S3', { repoName, error });
        }
      }
    } catch (error) {
      logger.warn('Failed to save repo config to S3 (non-fatal)', {
        error: error instanceof Error ? error.message : String(error)
      });
    }
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : 'Unknown error';
    tracker.failJob(jobId, errorMessage);
    logger.error('Indexing job failed', { jobId, error });
  }
}
