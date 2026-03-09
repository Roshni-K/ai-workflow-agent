import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// ============================================================================
// GitHub URL Utilities
// ============================================================================

/**
 * Parse owner/repo/branch from a GitHub URL.
 */
export function parseGitHubUrl(
  url: string
): { owner: string; repo: string; branch?: string } | null {
  try {
    const urlObj = new URL(url);
    const parts = urlObj.pathname.split('/').filter(Boolean);

    if (parts.length < 2) return null;

    return {
      owner: parts[0],
      repo: parts[1].replace(/\.git$/, ''),
      branch: parts[2] === 'tree' ? parts[3] : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Parse owner/repo from repo name ("owner-repo" format).
 */
export function parseRepoName(repoName: string): { owner: string; repo: string } | null {
  // The org name has one dash (e.g., "my-org"). Split at the second dash
  // to correctly handle repo names that contain dashes (e.g., "my-repo").
  const firstDash = repoName.indexOf('-');
  if (firstDash === -1) return null;
  const secondDash = repoName.indexOf('-', firstDash + 1);
  if (secondDash === -1 || secondDash >= repoName.length - 1) return null;
  return {
    owner: repoName.slice(0, secondDash),
    repo: repoName.slice(secondDash + 1),
  };
}

/**
 * Parse owner/repo from GitHub URL or repo name.
 */
export function parseOwnerRepo(input: string): { owner: string; repo: string } | null {
  const parsed = parseGitHubUrl(input);
  if (parsed) return { owner: parsed.owner, repo: parsed.repo };
  return parseRepoName(input);
}
