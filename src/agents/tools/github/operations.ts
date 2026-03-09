/**
 * GitHub Operations
 *
 * Core GitHub API operations for PR management and file operations.
 *
 * PR CREATION WORKFLOW:
 * The createPullRequest() function creates PRs entirely via GitHub API:
 * 1. Get base branch SHA from remote
 * 2. Create new branch remotely pointing to base SHA
 * 3. Upload/modify/delete files on new branch via API (no git push)
 * 4. Create pull request from new branch to base
 * 5. Add metadata (labels, reviewers, assignees)
 *
 * This means:
 * - No local git push required
 * - Target repo working directory is NEVER modified
 * - All changes go directly from sandbox -> GitHub -> PR
 * - PR branch only exists remotely until merged
 */

import { Octokit } from '@octokit/rest';
import type { GitHubConfig, Patch, PRMetadata, PRResult } from './types';

/**
 * Create a pull request with the given changes
 *
 * This creates the PR entirely via GitHub API without local git operations:
 * - Creates branch remotely from base branch
 * - Uploads patch files via Octokit API
 * - Creates PR with metadata
 * - No git push needed - everything done via API calls
 */
export async function createPullRequest(
  config: GitHubConfig,
  patch: Patch,
  metadata: PRMetadata
): Promise<PRResult> {
  const octokit = new Octokit({ auth: config.token });

  // 1. Get base branch SHA
  const { data: baseBranch } = await octokit.repos.getBranch({
    owner: config.owner,
    repo: config.repo,
    branch: config.baseBranch || 'master',
  });

  // 2. Create new branch
  await octokit.git.createRef({
    owner: config.owner,
    repo: config.repo,
    ref: `refs/heads/${metadata.branch}`,
    sha: baseBranch.commit.sha,
  });

  // 3. Apply patch files
  for (const file of patch.files) {
    if (file.action === 'delete') {
      await deleteFile(octokit, config, file.path, metadata.branch);
    } else {
      if (file.content === null || file.content === undefined) {
        throw new Error(
          `File content is required for ${file.action} action on ${file.path}`
        );
      }
      await createOrUpdateFile(octokit, config, file.path, file.content, metadata.branch);
    }
  }

  // 4. Build PR body
  const body = buildPRBody(patch, metadata);

  // 5. Create pull request
  const { data: pr } = await octokit.pulls.create({
    owner: config.owner,
    repo: config.repo,
    title: metadata.title,
    body,
    head: metadata.branch,
    base: config.baseBranch || 'master',
    draft: metadata.draft || false,
  });

  // 6. Add labels
  if (metadata.labels && metadata.labels.length > 0) {
    await octokit.issues.addLabels({
      owner: config.owner,
      repo: config.repo,
      issue_number: pr.number,
      labels: metadata.labels,
    });
  }

  // 7. Request reviewers
  if (metadata.reviewers && metadata.reviewers.length > 0) {
    await octokit.pulls.requestReviewers({
      owner: config.owner,
      repo: config.repo,
      pull_number: pr.number,
      reviewers: metadata.reviewers,
    });
  }

  // 8. Assign
  if (metadata.assignees && metadata.assignees.length > 0) {
    await octokit.issues.addAssignees({
      owner: config.owner,
      repo: config.repo,
      issue_number: pr.number,
      assignees: metadata.assignees,
    });
  }

  return {
    number: pr.number,
    url: pr.url,
    htmlUrl: pr.html_url,
    branch: metadata.branch,
  };
}

/**
 * Get pull request details
 */
export async function getPullRequest(
  config: GitHubConfig,
  prNumber: number
): Promise<PRResult & { state: string }> {
  const octokit = new Octokit({ auth: config.token });

  const { data: pr } = await octokit.pulls.get({
    owner: config.owner,
    repo: config.repo,
    pull_number: prNumber,
  });

  return {
    number: pr.number,
    url: pr.url,
    htmlUrl: pr.html_url,
    branch: pr.head.ref,
    state: pr.merged ? 'merged' : pr.state,
  };
}

/**
 * Create or update a file in the repository
 */
async function createOrUpdateFile(
  octokit: Octokit,
  config: GitHubConfig,
  path: string,
  content: string,
  branch: string
): Promise<void> {
  // Try to get existing file
  let sha: string | undefined;
  try {
    const { data: existingFile } = await octokit.repos.getContent({
      owner: config.owner,
      repo: config.repo,
      path,
      ref: branch,
    });

    if ('sha' in existingFile) {
      sha = existingFile.sha;
    }
  } catch {
    // File doesn't exist, will create new
  }

  // Create or update file
  await octokit.repos.createOrUpdateFileContents({
    owner: config.owner,
    repo: config.repo,
    path,
    message: `Update ${path}`,
    content: Buffer.from(content).toString('base64'),
    branch,
    sha,
  });
}

/**
 * Delete a file from the repository
 */
async function deleteFile(
  octokit: Octokit,
  config: GitHubConfig,
  path: string,
  branch: string
): Promise<void> {
  // Get file SHA
  const { data: file } = await octokit.repos.getContent({
    owner: config.owner,
    repo: config.repo,
    path,
    ref: branch,
  });

  if ('sha' in file) {
    await octokit.repos.deleteFile({
      owner: config.owner,
      repo: config.repo,
      path,
      message: `Delete ${path}`,
      sha: file.sha,
      branch,
    });
  }
}

/**
 * Build PR body with formatting
 */
function buildPRBody(patch: Patch, metadata: PRMetadata): string {
  let body = metadata.description + '\n\n';
  body += '## Changes\n\n';
  body += patch.explanation + '\n\n';
  body += '## Files Modified\n\n';

  for (const file of patch.files) {
    const emoji = file.action === 'create' ? '✨' : file.action === 'delete' ? '🗑️' : '✏️';
    body += `${emoji} \`${file.path}\` (${file.action})\n`;
  }

  body += '\n---\n';
  body += '_🤖 Generated by AURA_';

  return body;
}
