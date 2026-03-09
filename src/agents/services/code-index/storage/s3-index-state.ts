import { logger } from '@/agents/utils/logger';
import * as s3 from '@/agents/services/s3';
import type { IndexState, FileState } from '../incremental-tracker';

export class S3IndexStateStorage {
  private currentETag: string | undefined;

  private getS3Key(repoName: string): string {
    return s3.buildKey(`${repoName}.json`);
  }

  async downloadState(repoName: string): Promise<IndexState | null> {
    const key = this.getS3Key(repoName);

    try {
      logger.info('Downloading index state from S3', { bucket: s3.getBucket(), key });

      const result = await s3.get<{
        repoPath: string;
        lastIndexed: string;
        files: Record<string, FileState>;
        totalChunks: number;
      }>(key);

      if (!result) {
        return null;
      }

      this.currentETag = result.etag;

      const state: IndexState = {
        repoPath: result.data.repoPath,
        lastIndexed: new Date(result.data.lastIndexed),
        files: new Map(Object.entries(result.data.files)),
        totalChunks: result.data.totalChunks,
      };

      logger.info('Downloaded index state from S3', {
        key,
        etag: this.currentETag,
        filesCount: state.files.size,
        totalChunks: state.totalChunks,
      });

      return state;
    } catch (error: unknown) {
      logger.error('Failed to download index state from S3', { error, key });
      throw error;
    }
  }

  async uploadState(repoName: string, state: IndexState): Promise<void> {
    const key = this.getS3Key(repoName);

    const stateToSave = {
      ...state,
      files: Object.fromEntries(state.files),
    };

    try {
      logger.info('Uploading index state to S3', {
        bucket: s3.getBucket(),
        key,
        filesCount: state.files.size,
        totalChunks: state.totalChunks,
      });

      const result = await s3.put(key, stateToSave, {
        contentType: 'application/json',
        ifMatch: this.currentETag,
      });

      this.currentETag = result.etag;

      logger.info('Successfully uploaded index state to S3', {
        key,
        newETag: this.currentETag,
      });
    } catch (error: unknown) {
      if (error instanceof Error && error.message.includes('modified by another process')) {
        logger.error('ETag mismatch - index state was modified by another user', {
          key,
          currentETag: this.currentETag,
        });
        throw new Error(
          'Index state was modified by another user. Please sync again to get the latest state.'
        );
      }

      logger.error('Failed to upload index state to S3', { error, key });
      throw error;
    }
  }

}

export function createS3IndexStateStorage(): S3IndexStateStorage {
  const keyPrefix = process.env.AWS_INDEX_STATE_KEY_PREFIX || 'aura/index-states';
  const initialized = s3.initializeFromEnv(keyPrefix);

  if (!initialized) {
    throw new Error('S3 initialization failed - check AWS environment variables');
  }

  return new S3IndexStateStorage();
}
