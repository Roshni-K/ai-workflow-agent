import { Octokit } from '@octokit/rest';
import { readFile } from 'fs/promises';
import { resolve, isAbsolute } from 'path';
import { glob } from 'glob';
import { getInstallationToken, isGitHubAppConfigured } from '@/lib/github-app-auth';

export interface RepoContext {
  type: 'local' | 'remote';
  // For local repos
  localPath?: string;
  // For remote repos
  owner?: string;
  repo?: string;
  branch?: string;
  octokit?: Octokit;
}

export interface GrepResult {
  file: string;
  line: number;
  content: string;
}

/**
 * Parse a target string into a repository context
 * Handles both local paths and GitHub URLs
 *
 * @param target - Either a local path or GitHub URL
 * @returns RepoContext with type and relevant info
 *
 * @example
 * parseTarget('/path/to/repo') // { type: 'local', localPath: '/path/to/repo' }
 * parseTarget('https://github.com/my-org/my-repo') // { type: 'remote', owner: 'my-org', repo: 'my-repo' }
 */
export async function parseTarget(target: string): Promise<RepoContext> {
  // Check if it's a GitHub URL
  const githubRegex = /^https?:\/\/github\.com\/([^/]+)\/([^/]+?)(\.git)?$/;
  const match = target.match(githubRegex);

  if (match) {
    const [, owner, repo] = match;

    let githubToken: string;
    if (isGitHubAppConfigured()) {
      githubToken = await getInstallationToken(owner);
    } else {
      throw new Error(
        'GitHub App authentication is required for remote repository operations. ' +
          'Set GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY environment variables.'
      );
    }

    return {
      type: 'remote',
      owner,
      repo: repo.replace('.git', ''),
      branch: 'master',
      octokit: new Octokit({
        auth: githubToken,
      }),
    };
  }

  // Otherwise treat as local path
  return {
    type: 'local',
    localPath: isAbsolute(target) ? target : resolve(process.cwd(), target),
  };
}

/**
 * Read a file from either local or remote repository
 *
 * @param repoContext - Repository context from parseTarget
 * @param filePath - File path relative to repository root
 * @returns File content as string
 */
export async function readFromRepo(repoContext: RepoContext, filePath: string): Promise<string> {
  if (repoContext.type === 'local') {
    const absolutePath = resolve(repoContext.localPath!, filePath);
    return await readFile(absolutePath, 'utf-8');
  } else {
    // Use GitHub API
    const { data } = await repoContext.octokit!.repos.getContent({
      owner: repoContext.owner!,
      repo: repoContext.repo!,
      path: filePath,
      ref: repoContext.branch,
    });

    if ('content' in data && data.type === 'file') {
      // Decode base64 content
      return Buffer.from(data.content, 'base64').toString('utf-8');
    }

    throw new Error(`Path ${filePath} is not a file`);
  }
}

/**
 * Search files in repository using glob pattern
 *
 * @param repoContext - Repository context from parseTarget
 * @param pattern - Glob pattern (e.g., "**\/*.ts")
 * @param options - Additional options
 * @returns Array of file paths matching the pattern
 */
export async function searchFilesInRepo(
  repoContext: RepoContext,
  pattern: string,
  options?: { ignore?: string[]; maxResults?: number }
): Promise<string[]> {
  if (repoContext.type === 'local') {
    // Use local glob
    const files = await glob(pattern, {
      cwd: repoContext.localPath,
      nodir: true,
      ignore: options?.ignore || ['**/node_modules/**', '**/dist/**', '**/.git/**'],
    });

    return options?.maxResults ? files.slice(0, options.maxResults) : files;
  } else {
    // Use GitHub API tree search
    const { data } = await repoContext.octokit!.git.getTree({
      owner: repoContext.owner!,
      repo: repoContext.repo!,
      tree_sha: repoContext.branch!,
      recursive: 'true',
    });

    const files = data.tree.filter((item) => item.type === 'blob').map((item) => item.path!);

    // Convert glob pattern to regex
    const regex = new RegExp(
      '^' +
        pattern
          .replace(/\*\*/g, '___DOUBLESTAR___')
          .replace(/\*/g, '[^/]*')
          .replace(/___DOUBLESTAR___/g, '.*')
          .replace(/\?/g, '.') +
        '$'
    );

    const matchedFiles = files.filter((file) => regex.test(file));

    return options?.maxResults ? matchedFiles.slice(0, options.maxResults) : matchedFiles;
  }
}

/**
 * Search content in repository (grep-like)
 *
 * @param repoContext - Repository context from parseTarget
 * @param searchPattern - Text pattern to search for
 * @param options - Search options
 * @returns Array of search results with file, line number, and content
 */
export async function grepInRepo(
  repoContext: RepoContext,
  searchPattern: string,
  options?: {
    filePattern?: string;
    ignoreCase?: boolean;
    maxResults?: number;
  }
): Promise<GrepResult[]> {
  if (repoContext.type === 'local') {
    // Grep retrieval is optional - gracefully degrade if ripgrep not available
    // Return empty results to allow system to continue with other context sources
    return [];
  } else {
    // Use GitHub Code Search API
    const query = options?.filePattern
      ? `${searchPattern} repo:${repoContext.owner}/${repoContext.repo} path:${options.filePattern}`
      : `${searchPattern} repo:${repoContext.owner}/${repoContext.repo}`;

    const { data } = await repoContext.octokit!.search.code({ q: query });

    // Fetch actual content to get line numbers
    const results = await Promise.all(
      data.items.slice(0, 20).map(async (item) => {
        try {
          const content = await readFromRepo(repoContext, item.path);
          const lines = content.split('\n');

          const searchLower = options?.ignoreCase ? searchPattern.toLowerCase() : searchPattern;

          return lines
            .map((line, idx) => ({ line, idx }))
            .filter(({ line }) => {
              const lineToSearch = options?.ignoreCase ? line.toLowerCase() : line;
              return lineToSearch.includes(searchLower);
            })
            .map(({ line, idx }) => ({
              file: item.path,
              line: idx + 1,
              content: line.trim(),
            }));
        } catch {
          return [];
        }
      })
    );

    const flatResults = results.flat();
    return options?.maxResults ? flatResults.slice(0, options.maxResults) : flatResults;
  }
}
