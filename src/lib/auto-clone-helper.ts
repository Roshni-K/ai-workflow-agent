/**
 * Auto-Clone Helper
 *
 * Ensures indexed repositories are available locally for querying.
 *
 * Design philosophy:
 * - S3 config = Single source of truth for indexed repos (vector DB ready)
 * - Local clones are transient cache (lost on pod restart)
 * - Only clone repos that are already indexed (exist in S3 config)
 * - Prevents wasteful cloning of unindexed repos
 */

import { promises as fs } from 'fs';
import path from 'path';
import { cloneRepo, urlToRepoName } from '@/lib/repo-manager';
import { createS3RepoConfigStorage } from '@/agents/services/code-index/storage/s3-repo-config';
import { logger } from '@/agents/utils/logger';

const REPOS_DIR = '.aura/repos';

async function isRepoClonedLocally(repoName: string): Promise<boolean> {
  const repoPath = path.join(process.cwd(), REPOS_DIR, repoName);
  try {
    await fs.access(repoPath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Normalize repository identifier (URL or name) to repository name
 * URLs are converted to repo names (owner-repo), plain names pass through
 */
function normalizeRepoIdentifier(repoIdentifier: string): { repoName: string; isUrl: boolean; url?: string } {
  if (repoIdentifier.startsWith('http://') || repoIdentifier.startsWith('https://')) {
    const repoName = urlToRepoName(repoIdentifier);
    if (repoName) {
      return { repoName, isUrl: true, url: repoIdentifier };
    }
  }
  return { repoName: repoIdentifier, isUrl: false };
}

/**
 * Ensure repository is cloned locally, trigger background clone if needed
 *
 * Accepts GitHub URL or repo name (owner-repo)
 * Returns availability status and cloning state
 */
export async function ensureRepoAvailable(
  repoIdentifier: string | null | undefined
): Promise<{ available: boolean; cloning?: boolean; error?: string }> {
  if (!repoIdentifier) {
    return { available: true };
  }

  const { repoName } = normalizeRepoIdentifier(repoIdentifier);

  const isLocal = await isRepoClonedLocally(repoName);
  if (isLocal) {
    logger.info('Repository available locally', { repoName });
    return { available: true };
  }

  logger.info('Repository not found locally, checking S3', { repoName });

  try {
    const repoConfigStorage = createS3RepoConfigStorage();
    if (!repoConfigStorage) {
      return { available: false, cloning: false, error: 'S3 config not accessible. Please index the repository first.' };
    }

    const config = await repoConfigStorage.loadConfig();
    if (!config) {
      return { available: false, cloning: false, error: 'No indexed repositories found.' };
    }

    const repoEntry = config.repos.find((r) => r.name === repoName);
    if (!repoEntry) {
      logger.warn('Repository not indexed in S3', { repoName });
      return { available: false, cloning: false, error: `Repository "${repoName}" is not indexed. Please index it via /api/v0/repos/clone first.` };
    }

    if (!repoEntry.url) {
      return { available: false, cloning: false, error: 'Repository configuration is corrupted (missing URL)' };
    }

    logger.info('Cloning indexed repository', { repoName, url: repoEntry.url, branch: repoEntry.branch });

    cloneRepo(repoEntry.url, repoEntry.branch).then((result) => {
      const logFn = result.success ? logger.info : logger.error;
      logFn(result.success ? 'Repository cloned' : 'Clone failed', { repoName, error: result.error });
    }).catch((error) => logger.error('Clone exception', { repoName, error }));

    return { available: false, cloning: true };
  } catch (error) {
    logger.error('Error checking/cloning repository', { repoName, error });
    return { available: false, cloning: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}
