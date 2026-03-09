/**
 * Repository-specific validation command configuration
 */

import { parseGitHubUrl } from '@/lib/repo-manager';

export interface RepoValidationCommands {
  lint?: boolean;
  build?: boolean;
  test?: boolean;
}

/**
 * Configuration for which validation commands to run per repository
 */
export const REPO_VALIDATION_CONFIG: Record<string, RepoValidationCommands> = {
  mithril: {
    lint: true,
    build: true,
    test: false,
  },
};

/**
 * Check if validation command should run for repo
 */
export function shouldRunCommand(
  repoUrl: string | null | undefined,
  command: keyof RepoValidationCommands
): boolean {
  if (!repoUrl) return false;

  const parsed = parseGitHubUrl(repoUrl);
  if (!parsed) return false;

  const config = REPO_VALIDATION_CONFIG[parsed.repo];
  return config?.[command] === true;
}
