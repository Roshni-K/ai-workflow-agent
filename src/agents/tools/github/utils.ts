/**
 * GitHub Tool Utilities
 */

import type { GitHubConfig } from './types';
import { getRepoMetadata } from '@/lib/repo-manager';
import { getInstallationToken, isGitHubAppConfigured } from '@/lib/github-app-auth';

/**
 * Parse GitHub repository URL to extract owner and repo
 */
export function parseGitHubRepoUrl(url: string): { owner: string; repo: string } {
  const match = url.match(/github\.com[/:]([^/]+)\/([^/.]+)/);
  if (!match) {
    throw new Error(`Invalid GitHub repository URL format: ${url}`);
  }
  return { owner: match[1], repo: match[2] };
}

/**
 * Options for getGithubConfig
 */
export interface GetGithubConfigOptions {
  /** Override token from user session (takes precedence over env var) */
  token?: string | null;
  /** Repository name for multi-repo support */
  repoName?: string | null;
  /** Repository URL override (for multi-repo support) */
  repoUrl?: string | null;
}

/**
 * Validate and return GitHub configuration
 *
 * Token precedence:
 * 1. User-provided token (from OAuth session)
 * 2. Environment variable GITHUB_TOKEN (fallback)
 *
 * Repository resolution precedence:
 * 1. Provided repoName (uses stored metadata from .aura-repo.json)
 * 2. Provided repoUrl (parses owner/repo from URL)
 *
 * @param options - Optional configuration including user token and repo info
 * @throws Error if no token available or repo URL not provided
 */
export async function getGithubConfig(options: GetGithubConfigOptions = {}): Promise<GitHubConfig> {
  const { token, repoName, repoUrl: providedRepoUrl } = options;

  // Token precedence:
  // 1. User's OAuth token (from session) — for PR creation, acts as the user
  // 2. GitHub App installation token — server-side fallback
  let effectiveToken = token;
  if (!effectiveToken && isGitHubAppConfigured()) {
    // Resolve owner first to get the right installation token
    let tokenOrg: string | undefined;
    if (repoName) {
      const metadata = await getRepoMetadata(repoName);
      tokenOrg = metadata.owner;
    } else if (providedRepoUrl) {
      const parsed = parseGitHubRepoUrl(providedRepoUrl);
      tokenOrg = parsed.owner;
    }
    effectiveToken = await getInstallationToken(tokenOrg);
  }
  if (!effectiveToken) {
    throw new Error(
      'GitHub authentication required. Please login with GitHub or configure the GitHub App ' +
        '(set GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY).'
    );
  }

  let owner: string;
  let repo: string;

  // Priority 1: Use repoName to get metadata (multi-repo support)
  if (repoName) {
    const metadata = await getRepoMetadata(repoName);
    owner = metadata.owner;
    repo = metadata.repo;
  }
  // Priority 2: Parse provided repoUrl
  else if (providedRepoUrl) {
    const parsed = parseGitHubRepoUrl(providedRepoUrl);
    owner = parsed.owner;
    repo = parsed.repo;
  }
  // No fallback - explicit repo selection required
  else {
    throw new Error('Repository information is required. Please select a repository from the dropdown.');
  }

  return {
    token: effectiveToken,
    owner,
    repo,
    baseBranch: process.env.GITHUB_BASE_BRANCH || 'master',
  };
}
