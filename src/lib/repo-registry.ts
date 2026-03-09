/**
 * Repository Registry
 *
 * Simple in-memory registry for tracking all repositories and their indexing status.
 * Uses module-level state for persistence across API requests in the same Node.js process.
 *
 * Design:
 * - Module-level cache (not singleton pattern - simpler)
 * - S3 as persistent backing store
 * - Pure functions for state management
 * - Automatic lazy loading from S3
 */

import { createS3RepoConfigStorage } from '@/agents/services/code-index/storage/s3-repo-config';
import { logger } from '@/agents/utils/logger';

export interface RegistryRepo {
  name: string;
  path: string;
  url?: string;
  branch?: string;
  status: 'ready' | 'indexing' | 'failed';
  lastIndexed?: string;
  jobId?: string;
}

// Module-level state (persists across requests in same process)
const repoCache = new Map<string, RegistryRepo>();
let cacheInitialized = false;
let lastS3Sync = 0;
const S3_SYNC_INTERVAL_MS = 30000; // Sync with S3 every 30 seconds

/**
 * Initialize registry from S3 (lazy loaded on first access)
 */
async function ensureInitialized(): Promise<void> {
  if (cacheInitialized && Date.now() - lastS3Sync < S3_SYNC_INTERVAL_MS) {
    return; // Cache is fresh
  }

  logger.info('Initializing repo registry from S3');

  const repoConfigStorage = createS3RepoConfigStorage();
  if (!repoConfigStorage) {
    logger.warn('S3 not available, registry will use job tracker only');
    cacheInitialized = true;
    return;
  }

  try {
    const config = await repoConfigStorage.loadConfig();
    if (config && config.repos.length > 0) {
      // Merge S3 data with existing cache (preserve in-flight indexing status)
      for (const s3Repo of config.repos) {
        const existing = repoCache.get(s3Repo.name);

        if (existing && existing.status === 'indexing') {
          // Keep indexing status, but update metadata from S3
          existing.url = s3Repo.url;
          existing.branch = s3Repo.branch;
        } else {
          // Determine status based on indexComplete flag
          let status: 'ready' | 'indexing' | 'failed' = 'ready';
          if (s3Repo.indexComplete === false) {
            status = 'failed'; // Incomplete after restart = failed, needs sync
          }

          // Add or update with S3 data
          repoCache.set(s3Repo.name, {
            name: s3Repo.name,
            path: `${process.cwd()}/.aura/repos/${s3Repo.name}`,
            url: s3Repo.url,
            branch: s3Repo.branch,
            status,
            lastIndexed: s3Repo.lastIndexed,
            jobId: s3Repo.jobId,
          });
        }
      }

      logger.info('Registry initialized from S3', {
        s3Repos: config.repos.length,
        cachedRepos: repoCache.size,
      });
    }

    lastS3Sync = Date.now();
    cacheInitialized = true;
  } catch (error) {
    logger.error('Failed to initialize registry from S3', { error });
    cacheInitialized = true; // Don't retry on every request
  }
}

/**
 * Get all repositories with their current status
 */
export async function getAllRepos(): Promise<RegistryRepo[]> {
  await ensureInitialized();
  return Array.from(repoCache.values());
}

/**
 * Register a new repository (called when cloning starts)
 */
export async function registerRepo(repo: {
  name: string;
  path: string;
  url?: string;
  branch?: string;
  jobId?: string;
}): Promise<void> {
  await ensureInitialized();

  logger.info('Registering repo in registry', { repoName: repo.name });

  repoCache.set(repo.name, {
    name: repo.name,
    path: repo.path,
    url: repo.url,
    branch: repo.branch,
    status: 'indexing', // New repos start as indexing
    jobId: repo.jobId,
  });
}

/**
 * Update repository status (called by job tracker or indexing completion)
 */
export async function updateRepoStatus(
  repoName: string,
  status: 'ready' | 'indexing' | 'failed',
  options?: {
    jobId?: string;
    error?: string;
    lastIndexed?: string;
  }
): Promise<void> {
  await ensureInitialized();

  const repo = repoCache.get(repoName);
  if (!repo) {
    logger.warn('Cannot update status for unknown repo', { repoName, status });
    return;
  }

  logger.info('Updating repo status in registry', { repoName, status });

  repo.status = status;
  if (options?.jobId) repo.jobId = options.jobId;
  if (options?.lastIndexed) repo.lastIndexed = options.lastIndexed;

  // If status is 'ready', clear jobId (job completed)
  if (status === 'ready') {
    delete repo.jobId;
  }
}

/**
 * Get a specific repository by name
 */
export async function getRepo(repoName: string): Promise<RegistryRepo | undefined> {
  await ensureInitialized();
  return repoCache.get(repoName);
}

/**
 * Force refresh from S3 (called after successful indexing saves to S3)
 */
export async function refreshFromS3(): Promise<void> {
  lastS3Sync = 0; // Invalidate cache
  cacheInitialized = false;
  await ensureInitialized();
}

/**
 * Resolve a user-typed repo alias (e.g., "aura") to the canonical registry name
 * (e.g., "my-org-my-repo"). Returns the input unchanged if already canonical
 * or no match is found.
 *
 * Match priority:
 * 1. Exact match in registry (already canonical)
 * 2. Suffix match: registry name ends with `-<alias>`
 * 3. No match — return input as-is (best effort)
 */
export async function resolveRepoAlias(alias: string): Promise<string> {
  await ensureInitialized();

  // Exact match — already canonical
  if (repoCache.has(alias)) return alias;

  // Suffix match — find registry entry ending with -<alias>
  const suffix = `-${alias}`;
  for (const canonical of repoCache.keys()) {
    if (canonical.endsWith(suffix)) return canonical;
  }

  // No match — return as-is
  return alias;
}

/**
 * Clear registry (useful for testing)
 */
export function clearRegistry(): void {
  repoCache.clear();
  cacheInitialized = false;
  lastS3Sync = 0;
  logger.info('Registry cleared');
}
