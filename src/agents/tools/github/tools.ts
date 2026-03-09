/**
 * GitHub LangChain Tools
 *
 * LangChain tool wrappers for GitHub operations.
 */

import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { createPullRequest, getPullRequest } from './operations';
import { getGithubConfig } from './utils';
import { getInstallationToken, isGitHubAppConfigured } from '@/lib/github-app-auth';
import type { Patch } from './types';

/**
 * Create PR tool for generating pull requests
 *
 * @example
 * ```typescript
 * await createPRTool.invoke({
 *   patch: {
 *     files: [{ path: 'src/Button.tsx', content: '...', action: 'create' }],
 *     explanation: 'Added Button component'
 *   },
 *   title: 'feat: Add Button',
 *   description: 'Implements Button',
 *   branch: 'feature/button'
 * });
 * ```
 */
export const createPRTool = tool(
  async ({ patch, title, description, branch, labels, reviewers, assignees, draft }) => {
    try {
      const config = await getGithubConfig();

      const result = await createPullRequest(config, patch as Patch, {
        title,
        description,
        branch,
        labels: labels ? labels.split(',').map((l) => l.trim()) : undefined,
        reviewers: reviewers ? reviewers.split(',').map((r) => r.trim()) : undefined,
        assignees: assignees ? assignees.split(',').map((a) => a.trim()) : undefined,
        draft: draft || false,
      });

      return `✓ Pull request created successfully

PR #${result.number}: ${result.htmlUrl}
Branch: ${result.branch}`;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      return `Error creating pull request: ${errorMessage}`;
    }
  },
  {
    name: 'create_pull_request',
    description:
      'Create a GitHub pull request from code changes. Requires GitHub App configuration or user authentication.',
    schema: z.object({
      patch: z.object({
        files: z.array(
          z.object({
            path: z.string().describe('File path'),
            content: z.string().describe('File content'),
            action: z.enum(['create', 'update', 'delete']).describe('Action to perform'),
          })
        ),
        explanation: z.string().describe('Explanation of changes'),
      }),
      title: z.string().describe('PR title'),
      description: z.string().describe('PR description/body'),
      branch: z.string().describe('Branch name for the PR'),
      labels: z.string().optional().describe('Comma-separated labels (e.g., "bug,urgent")'),
      reviewers: z.string().optional().describe('Comma-separated reviewer usernames'),
      assignees: z.string().optional().describe('Comma-separated assignee usernames'),
      draft: z.boolean().optional().describe('Create as draft PR (default: false)'),
    }),
  }
);

/**
 * Get PR tool for fetching pull request details
 *
 * @example
 * ```typescript
 * await getPRTool.invoke({ prNumber: 123 });
 * ```
 */
export const getPRTool = tool(
  async ({ prNumber }) => {
    try {
      const config = await getGithubConfig();
      const result = await getPullRequest(config, prNumber);

      return `Pull Request #${result.number}

URL: ${result.htmlUrl}
Branch: ${result.branch}
State: ${result.state}`;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      return `Error fetching pull request: ${errorMessage}`;
    }
  },
  {
    name: 'get_pull_request',
    description:
      'Get details about a GitHub pull request. Requires GitHub App configuration or user authentication.',
    schema: z.object({
      prNumber: z.number().describe('Pull request number'),
    }),
  }
);


/**
 * Read GitHub File Tool for fetching file content from a GitHub repository
 * ```
 */

export async function readGitHubFileDirect(filePath: string, branch : string = 'master'): Promise<string | null> {
  try {
    const owner = process.env.GITHUB_REPO_OWNER || '';
    const repo = process.env.GITHUB_REPO_NAME || '';
    let token: string | undefined;
    if (isGitHubAppConfigured()) {
      try {
        token = await getInstallationToken(owner);
      } catch {
        console.warn('[readGitHubFileDirect] Failed to get installation token, proceeding without auth');
      }
    }

    const url = `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}?ref=${branch}`;
    
    console.log(`[readGitHubFileDirect] Fetching: ${url}`);
    
    const headers: Record<string, string> = {
      'Accept': 'application/vnd.github.v3.raw',
      'User-Agent': 'Aura-Validation-Tool'
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    } else {
      console.warn(`[readGitHubFileDirect] No GitHub token found, API requests may be rate limited`);
    }

    const response = await fetch(url, { headers });

    console.log(`[readGitHubFileDirect] Response status: ${response.status}`);

    if (!response.ok) {
      if (response.status === 404) {
        console.log(`[readGitHubFileDirect] File not found: ${filePath}`);
        return null;
      }
      const errorText = await response.text();
      console.error(`[readGitHubFileDirect] GitHub API error: ${response.status} ${response.statusText}`, errorText);
      throw new Error(`GitHub API error: ${response.status} ${response.statusText}`);
    }

    const content = await response.text();
    console.log(`[readGitHubFileDirect] Successfully read file ${filePath}, length: ${content.length}`);
    return content;
    
  } catch (error) {
    console.error(`[readGitHubFileDirect] Error reading file ${filePath}:`, error);
    return null;
  }
}