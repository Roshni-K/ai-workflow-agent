/**
 * Repository Manager
 *
 * Utilities for cloning and managing GitHub repositories in .aura/repos/
 */

import { spawn } from 'child_process';
import { promises as fs } from 'fs';
import path from 'path';
import { logger } from '@/agents/utils/logger';
import { parseGitHubUrl as parseGitHubUrlUtil } from '@/lib/utils';
import { getInstallationToken, isGitHubAppConfigured } from '@/lib/github-app-auth';

const REPOS_DIR = '.aura/repos';
export const DEFAULT_BRANCH = 'master';

/**
 * Refresh the git remote URL with a fresh GitHub App installation token.
 * Installation tokens are short-lived (~1 hour), so this must be called
 * before any remote git operation (pull, fetch, push) on existing repos.
 *
 * @param repoPath - Path to the git repository
 * @param owner - GitHub org/user that owns the repo
 */
export async function refreshRemoteAuth(repoPath: string, owner: string): Promise<void> {
  if (!isGitHubAppConfigured()) return;

  const githubToken = await getInstallationToken(owner);
  // Read current remote URL to reconstruct the authenticated version
  const getUrl = spawn('git', ['remote', 'get-url', 'origin'], { cwd: repoPath });
  const currentUrl = await new Promise<string>((resolve, reject) => {
    let output = '';
    getUrl.stdout.on('data', (data) => { output += data.toString(); });
    getUrl.on('close', (code) => code === 0 ? resolve(output.trim()) : reject(new Error('Failed to get remote URL')));
    getUrl.on('error', reject);
  });

  // Normalize to plain HTTPS URL, then inject fresh token
  let cleanUrl = currentUrl;
  // Strip existing credentials from HTTPS URL (e.g., https://x-access-token:old@github.com/...)
  cleanUrl = cleanUrl.replace(/https:\/\/[^@]+@github\.com\//, 'https://github.com/');
  // Convert SSH URL to HTTPS (e.g., git@github.com:owner/repo.git -> https://github.com/owner/repo.git)
  cleanUrl = cleanUrl.replace(/^git@github\.com:/, 'https://github.com/');

  if (!cleanUrl.startsWith('https://github.com/')) {
    throw new Error(`Unsupported remote URL format: ${currentUrl}`);
  }

  const authenticatedUrl = cleanUrl.replace('https://github.com/', `https://x-access-token:${githubToken}@github.com/`);

  const setUrl = spawn('git', ['remote', 'set-url', 'origin', authenticatedUrl], { cwd: repoPath });
  await new Promise<void>((resolve, reject) => {
    setUrl.on('close', (code) => code === 0 ? resolve() : reject(new Error('Failed to set remote URL')));
    setUrl.on('error', reject);
  });

  logger.debug('Refreshed remote URL with fresh installation token', { repoPath, owner });
}

export interface CloneResult {
  success: boolean;
  repoPath: string;
  repoName: string;
  error?: string;
  synced?: boolean; // true if repo already existed and was synced instead of cloned
}

export interface RepoInfo {
  name: string;
  path: string;
  url?: string;
  branch?: string;
  lastUpdated?: Date;
}

/**
 * Repository metadata stored in .aura/repos/<repo-name>/.aura-repo.json
 */
export interface RepoMetadata {
  owner: string;
  repo: string;
  url: string;
  branch: string;
  clonedAt: string;
}

/**
 * Parse GitHub URL and extract owner/repo/branch
 */
export function parseGitHubUrl(
  url: string
): { owner: string; repo: string; branch?: string } | null {
  const result = parseGitHubUrlUtil(url);

  if (!result) {
    logger.error('Failed to parse GitHub URL', { url });
    return null;
  }

  logger.debug('Parsed GitHub URL', { url, result });
  return result;
}

/**
 * Generate safe directory name from GitHub URL
 * Note: Branch is intentionally excluded - use git checkout to switch branches
 */
export function generateRepoName(owner: string, repo: string): string {
  const sanitized = `${owner}-${repo}`;
  // Remove any unsafe characters
  return sanitized.replace(/[^a-zA-Z0-9\-_]/g, '-');
}

/**
 * Convert GitHub URL to repository name
 * Handles null/undefined URLs and invalid formats
 *
 * @param url - GitHub repository URL (e.g., https://github.com/owner/repo)
 * @returns Repository name (e.g., "owner-repo") or null if URL is invalid/missing
 *
 * @example
 * urlToRepoName("https://github.com/my-org/my-repo") // => "my-org-my-repo"
 * urlToRepoName(null) // => null
 * urlToRepoName("invalid") // => null
 */
export function urlToRepoName(url: string | null | undefined): string | null {
  if (!url) return null;
  // If the value is a GitHub URL, parse it to extract owner-repo name
  const parsed = parseGitHubUrl(url);
  if (parsed) return generateRepoName(parsed.owner, parsed.repo);
  // If it's not a URL, treat it as an already-resolved repo name (e.g., from localStorage)
  return url;
}

/**
 * Clone a GitHub repository to .aura/repos/
 */
export async function cloneRepo(
  githubUrl: string,
  branch?: string,
  onProgress?: (message: string) => void
): Promise<CloneResult> {
  console.log('[CLONE_REPO] Starting clone for:', githubUrl);

  try {
    // Parse GitHub URL
    const parsed = parseGitHubUrl(githubUrl);
    if (!parsed) {
      console.error('[CLONE_REPO] Failed to parse URL:', githubUrl);
      return {
        success: false,
        repoPath: '',
        repoName: '',
        error: 'Invalid GitHub URL format',
      };
    }

    console.log('[CLONE_REPO] Parsed URL:', parsed);

    const targetBranch = branch || parsed.branch || DEFAULT_BRANCH;
    const repoName = generateRepoName(parsed.owner, parsed.repo);
    const repoPath = path.join(process.cwd(), REPOS_DIR, repoName);

    console.log('[CLONE_REPO] Target path:', repoPath);

    // Ensure .aura/repos directory exists
    const reposDir = path.join(process.cwd(), REPOS_DIR);
    console.log('[CLONE_REPO] Ensuring repos directory exists:', reposDir);
    await fs.mkdir(reposDir, { recursive: true });

    // Check if repo already exists - if so, pull latest changes
    try {
      await fs.access(repoPath);

      onProgress?.('Repository exists, syncing latest changes...');
      logger.info('Repository exists, pulling latest changes', { repoPath });

      // Refresh auth token before pulling (installation tokens are short-lived)
      try {
        await refreshRemoteAuth(repoPath, parsed.owner);
      } catch (tokenError) {
        logger.warn('Failed to refresh remote auth for pull', {
          error: tokenError instanceof Error ? tokenError.message : 'Unknown error',
        });
      }

      // Pull latest changes
      await new Promise<void>((resolve, reject) => {
        const gitPull = spawn('git', ['pull', '--ff-only'], { cwd: repoPath });

        let errorOutput = '';

        gitPull.stdout.on('data', (data) => {
          const message = data.toString();
          onProgress?.(message);
          logger.debug('git pull stdout', { message });
        });

        gitPull.stderr.on('data', (data) => {
          const message = data.toString();
          onProgress?.(message);
          errorOutput += message;
          logger.debug('git pull stderr', { message });
        });

        gitPull.on('close', (code) => {
          if (code === 0) {
            resolve();
          } else {
            reject(new Error(`git pull failed with code ${code}: ${errorOutput}`));
          }
        });

        gitPull.on('error', (error) => {
          reject(new Error(`Failed to start git pull: ${error.message}`));
        });
      });

      logger.info('Repository synced successfully', { repoName, repoPath });

      return {
        success: true,
        repoPath,
        repoName,
        synced: true,
      };
    } catch (err) {
      // Check if it's a "directory doesn't exist" error - proceed with clone
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        // Directory doesn't exist, proceed with clone below
      } else {
        // Git pull failed
        return {
          success: false,
          repoPath: '',
          repoName: '',
          error: err instanceof Error ? err.message : 'Failed to sync repository',
        };
      }
    }

    onProgress?.('Cloning repository...');
    logger.info('Cloning repository', {
      url: githubUrl,
      branch: targetBranch,
      targetPath: repoPath,
    });

    // Build authenticated URL for private repos using GitHub App installation token
    let cloneUrl = githubUrl;
    try {
      if (isGitHubAppConfigured()) {
        const githubToken = await getInstallationToken(parsed.owner);
        // Convert https://github.com/owner/repo to https://x-access-token:<token>@github.com/owner/repo.git
        cloneUrl = githubUrl
          .replace(/\/+$/, '') // Remove trailing slashes
          .replace('https://github.com/', `https://x-access-token:${githubToken}@github.com/`);
        if (!cloneUrl.endsWith('.git')) {
          cloneUrl += '.git';
        }
        console.log('[CLONE_REPO] Using GitHub App installation token for clone');
      }
    } catch (tokenError) {
      logger.warn('Failed to get GitHub App installation token, attempting unauthenticated clone', {
        error: tokenError instanceof Error ? tokenError.message : 'Unknown error',
      });
    }

    // Clone repository (shallow clone for speed)
    await new Promise<void>((resolve, reject) => {
      const args = [
        'clone',
        '--depth',
        '1',
        '--single-branch',
        '--branch',
        targetBranch,
        cloneUrl,
        repoPath,
      ];

      const gitClone = spawn('git', args);

      let errorOutput = '';

      gitClone.stdout.on('data', (data) => {
        const message = data.toString();
        onProgress?.(message);
        logger.debug('git clone stdout', { message });
      });

      gitClone.stderr.on('data', (data) => {
        const message = data.toString();
        onProgress?.(message);
        errorOutput += message;
        logger.debug('git clone stderr', { message });
      });

      gitClone.on('close', (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`git clone failed with code ${code}: ${errorOutput}`));
        }
      });

      gitClone.on('error', (error) => {
        reject(new Error(`Failed to start git clone: ${error.message}`));
      });
    });

    logger.info('Repository cloned successfully', { repoName, repoPath });

    // Save repository metadata for multi-repo support
    await saveRepoMetadata(repoPath, {
      owner: parsed.owner,
      repo: parsed.repo,
      url: githubUrl,
      branch: targetBranch,
      clonedAt: new Date().toISOString(),
    });

    return {
      success: true,
      repoPath,
      repoName,
    };
  } catch (error) {
    logger.error('Failed to clone repository', { error, url: githubUrl });
    return {
      success: false,
      repoPath: '',
      repoName: '',
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * List all cloned repositories in .aura/repos/
 */
export async function listClonedRepos(): Promise<RepoInfo[]> {
  const reposPath = path.join(process.cwd(), REPOS_DIR);

  try {
    await fs.access(reposPath);
  } catch {
    // Directory doesn't exist yet
    return [];
  }

  try {
    const entries = await fs.readdir(reposPath, { withFileTypes: true });
    const repos: RepoInfo[] = [];

    for (const entry of entries) {
      if (entry.isDirectory()) {
        const repoPath = path.join(reposPath, entry.name);
        const info: RepoInfo = {
          name: entry.name,
          path: repoPath,
        };

        // Try to get git remote URL
        try {
          const gitConfigPath = path.join(repoPath, '.git', 'config');
          const gitConfig = await fs.readFile(gitConfigPath, 'utf-8');
          const urlMatch = gitConfig.match(/url = (.+)/);
          if (urlMatch) {
            info.url = urlMatch[1];
          }

          // Get current branch
          const headPath = path.join(repoPath, '.git', 'HEAD');
          const head = await fs.readFile(headPath, 'utf-8');
          const branchMatch = head.match(/ref: refs\/heads\/(.+)/);
          if (branchMatch) {
            info.branch = branchMatch[1].trim();
          }

          // Get last modified time
          const stats = await fs.stat(repoPath);
          info.lastUpdated = stats.mtime;
        } catch (error) {
          logger.debug('Failed to read git info', { repoPath, error });
        }

        repos.push(info);
      }
    }

    return repos;
  } catch (error) {
    logger.error('Failed to list cloned repositories', { error });
    return [];
  }
}

/**
 * Delete a cloned repository
 */
export async function deleteRepo(repoName: string): Promise<{ success: boolean; error?: string }> {
  const repoPath = path.join(process.cwd(), REPOS_DIR, repoName);

  try {
    // Verify it's within .aura/repos for safety
    const normalizedPath = path.normalize(repoPath);
    const normalizedReposDir = path.normalize(path.join(process.cwd(), REPOS_DIR));

    if (!normalizedPath.startsWith(normalizedReposDir)) {
      return {
        success: false,
        error: 'Invalid repository path - must be within .aura/repos/',
      };
    }

    // Check if directory exists
    await fs.access(repoPath);

    // Delete directory recursively
    await fs.rm(repoPath, { recursive: true, force: true });

    logger.info('Repository deleted', { repoName, repoPath });

    return { success: true };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return {
        success: false,
        error: 'Repository not found',
      };
    }

    logger.error('Failed to delete repository', { error, repoName });
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Check if git is installed and available
 */
export async function checkGitAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    const gitVersion = spawn('git', ['--version']);

    gitVersion.on('close', (code) => {
      resolve(code === 0);
    });

    gitVersion.on('error', () => {
      resolve(false);
    });
  });
}

/**
 * Get the active repository URL from environment variable
 */
export function getActiveRepositoryUrl(): string | null {
  return process.env.TARGET_ACTIVE_REPOSITORY || null;
}

/**
 * Ensure the active repository from env is cloned/synced
 * Called on app startup or first access
 *
 * @returns CloneResult if repo was cloned/synced, null if no env var set
 */
export async function ensureActiveRepository(): Promise<CloneResult | null> {
  const repoUrl = getActiveRepositoryUrl();

  console.log('[ENSURE_REPO] Checking TARGET_ACTIVE_REPOSITORY:', repoUrl);

  if (!repoUrl) {
    console.log('[ENSURE_REPO] No TARGET_ACTIVE_REPOSITORY set, skipping auto-clone');
    logger.info('No TARGET_ACTIVE_REPOSITORY set, skipping auto-clone');
    return null;
  }

  // Check if git is available
  const gitAvailable = await checkGitAvailable();
  if (!gitAvailable) {
    console.error('[ENSURE_REPO] Git is not installed or not available');
    return {
      success: false,
      repoPath: '',
      repoName: '',
      error: 'Git is not installed or not available in the environment',
    };
  }

  console.log('[ENSURE_REPO] Ensuring active repository is available:', repoUrl);
  logger.info('Ensuring active repository is available', { url: repoUrl });

  // Clone or sync the repository
  const result = await cloneRepo(repoUrl);

  if (result.success) {
    console.log('[ENSURE_REPO] Repository ready:', result.repoPath, 'synced:', result.synced);
    logger.info('Active repository ready', {
      repoName: result.repoName,
      repoPath: result.repoPath,
      synced: result.synced,
    });
  } else {
    console.error('[ENSURE_REPO] Failed to ensure active repository:', result.error);
    logger.error('Failed to ensure active repository', { error: result.error });
  }

  return result;
}

/**
 * Resolve repository path from name
 *
 * Requires explicit repository name for multi-repo support.
 * Throws error if repoName is not provided or if specified repo is not found.
 *
 * @param repoName - Repository name (e.g., "my-org-my-repo")
 * @returns Full path to the repository
 */
export async function resolveRepoPath(repoName?: string | null): Promise<string> {
  // Require explicit repo name
  if (!repoName) {
    throw new Error('Repository name is required. Please select a repository from the dropdown.');
  }

  const repoPath = path.join(process.cwd(), REPOS_DIR, repoName);

  // Verify the repo exists
  try {
    await fs.access(repoPath);
    logger.info('Resolved repository path', { repoName, repoPath });
    return repoPath;
  } catch {
    throw new Error(`Repository "${repoName}" not found at ${repoPath}. Please ensure the repository is cloned.`);
  }
}

/**
 * Save repository metadata to .aura-repo.json
 */
async function saveRepoMetadata(repoPath: string, metadata: RepoMetadata): Promise<void> {
  const metadataPath = path.join(repoPath, '.aura-repo.json');
  try {
    await fs.writeFile(metadataPath, JSON.stringify(metadata, null, 2), 'utf-8');
    logger.info('Repository metadata saved', { repoPath, metadata });
  } catch (error) {
    logger.error('Failed to save repository metadata', { error, repoPath });
  }
}

/**
 * Load repository metadata from .aura-repo.json
 */
async function loadRepoMetadata(repoPath: string): Promise<RepoMetadata | null> {
  const metadataPath = path.join(repoPath, '.aura-repo.json');
  try {
    const content = await fs.readFile(metadataPath, 'utf-8');
    return JSON.parse(content) as RepoMetadata;
  } catch {
    logger.debug('Repository metadata not found, will use git config fallback', { repoPath });
    return null;
  }
}

/**
 * Get repository metadata (owner, repo, url)
 *
 * Reads from .aura-repo.json metadata file (preferred) or falls back to parsing git config.
 * Throws error if repoName is not provided or repo not found.
 *
 * @param repoName - Repository name (e.g., "my-org-my-repo")
 * @returns Repository metadata with owner, repo, and url
 */
export async function getRepoMetadata(repoName?: string | null): Promise<RepoMetadata> {
  if (!repoName) {
    throw new Error('Repository name is required. Please select a repository from the dropdown.');
  }

  const repoPath = path.join(process.cwd(), REPOS_DIR, repoName);

  // Verify the repo exists
  try {
    await fs.access(repoPath);
  } catch {
    throw new Error(`Repository "${repoName}" not found at ${repoPath}. Please ensure the repository is cloned.`);
  }

  // Try to load from metadata file first
  const metadata = await loadRepoMetadata(repoPath);
  if (metadata) {
    logger.info('Loaded repository metadata from file', { repoName, metadata });
    return metadata;
  }

  // Fallback: Parse git config
  try {
    const gitConfigPath = path.join(repoPath, '.git', 'config');
    const gitConfig = await fs.readFile(gitConfigPath, 'utf-8');
    const urlMatch = gitConfig.match(/url = (.+)/);

    if (!urlMatch) {
      throw new Error(`No git remote URL found for repository "${repoName}"`);
    }

    const url = urlMatch[1].trim();
    const parsed = parseGitHubUrl(url);

    if (!parsed) {
      throw new Error(`Invalid GitHub URL in git config: ${url}`);
    }

    // Get current branch
    const headPath = path.join(repoPath, '.git', 'HEAD');
    const head = await fs.readFile(headPath, 'utf-8');
    const branchMatch = head.match(/ref: refs\/heads\/(.+)/);
    const branch = branchMatch ? branchMatch[1].trim() : DEFAULT_BRANCH;

    const fallbackMetadata: RepoMetadata = {
      owner: parsed.owner,
      repo: parsed.repo,
      url,
      branch,
      clonedAt: new Date().toISOString(),
    };

    // Save for future use
    await saveRepoMetadata(repoPath, fallbackMetadata);

    logger.info('Generated repository metadata from git config', { repoName, fallbackMetadata });
    return fallbackMetadata;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(`Repository "${repoName}" not found at ${repoPath}. Please ensure the repository is cloned.`);
    }
    throw error;
  }
}

/**
 * Get repository URL from repository name
 *
 * Reads git remote URL from the cloned repository.
 * Throws error if repoName is not provided or repo not found.
 *
 * @param repoName - Repository name (e.g., "my-org-my-repo")
 * @returns GitHub repository URL
 */
export async function getRepoUrl(repoName?: string | null): Promise<string> {
  const metadata = await getRepoMetadata(repoName);
  return metadata.url;
}
