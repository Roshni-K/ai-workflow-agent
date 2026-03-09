/**
 * NODE: showSandboxChanges
 * Shows sandbox changes (diffs) to user for information
 */

import type { CodingStateType } from '@/agents/graphs/coding/state';
import type { RunnableConfig } from '@langchain/core/runnables';
import { StreamMessageType } from '@/lib/types/messages';
import fs from 'fs/promises';
import path from 'path';
import chalk from 'chalk';
import { exec } from 'child_process';
import { promisify } from 'util';
import { urlToRepoName, resolveRepoPath } from '@/lib/repo-manager';

const execAsync = promisify(exec);

interface FileDiff {
  path: string;
  diff: string;
  hasChanges: boolean;
}

/**
 * Generate diff for a single file between original and sandbox
 */
async function generateFileDiff(
  originalPath: string,
  sandboxPath: string,
  relativePath: string
): Promise<FileDiff> {
  // Check file existence
  const [originalExists, sandboxExists] = await Promise.all([
    fs
      .access(originalPath)
      .then(() => true)
      .catch(() => false),
    fs
      .access(sandboxPath)
      .then(() => true)
      .catch(() => false),
  ]);

  if (!sandboxExists) {
    return { path: relativePath, diff: 'File not found in sandbox', hasChanges: false };
  }

  if (!originalExists) {
    const content = await fs.readFile(sandboxPath, 'utf-8');
    return { path: relativePath, diff: `NEW FILE\n${content}`, hasChanges: true };
  }

  // Generate diff using git
  try {
    const { stdout: diff } = await execAsync(`git diff --no-index "${originalPath}" "${sandboxPath}" || true`, {
      maxBuffer: 10 * 1024 * 1024,
    });

    return {
      path: relativePath,
      diff: diff || 'No changes detected',
      hasChanges: diff.length > 0,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return { path: relativePath, diff: `Error: ${errorMessage}`, hasChanges: false };
  }
}

/**
 * Display a single file diff with color formatting
 */
function displayFileDiff(diff: FileDiff): void {
  console.log(chalk.bold.cyan(`\n${diff.path}`));

  if (!diff.hasChanges) {
    console.log(chalk.gray('No changes\n'));
    return;
  }

  diff.diff.split('\n').forEach((line) => {
    if (line.startsWith('+') && !line.startsWith('+++')) {
      console.log(chalk.green(line));
    } else if (line.startsWith('-') && !line.startsWith('---')) {
      console.log(chalk.red(line));
    } else if (line.startsWith('@@')) {
      console.log(chalk.yellow(line));
    } else if (line.startsWith('diff --git') || line.startsWith('index ')) {
      // Skip git metadata lines
    } else {
      console.log(chalk.gray(line));
    }
  });
}

export async function showSandboxChangesNode(
  state: CodingStateType,
  config?: RunnableConfig
): Promise<Partial<CodingStateType>> {
  const { currentPatch, sandboxDir, selectedRepo } = state;

  if (!currentPatch?.files?.length) {
    throw new Error('No patch to review');
  }

  if (!sandboxDir) {
    throw new Error('Sandbox directory not found');
  }

  if (!selectedRepo) {
    throw new Error('Repository selection is required. Please select a repository from the dropdown.');
  }

  // Convert GitHub URL to directory name
  const repoName = urlToRepoName(selectedRepo);

  // Resolve repository path from name
  const targetRepoPath = await resolveRepoPath(repoName);

  console.log(chalk.bold('\n🔍 Code Changes\n'));

  // Generate and display diffs
  const changes: FileDiff[] = [];
  for (const file of currentPatch.files) {
    const originalPath = path.join(targetRepoPath, file.path);
    const sandboxPath = path.join(sandboxDir, file.path);
    const diff = await generateFileDiff(originalPath, sandboxPath, file.path);
    changes.push(diff);
    displayFileDiff(diff);
  }

  const modifiedCount = changes.filter((c) => c.hasChanges).length;
  console.log(
    chalk.cyan(
      `\nTotal files: ${changes.length} (Modified: ${modifiedCount}, Unchanged: ${changes.length - modifiedCount})\n`
    )
  );

  // Send diff data to UI
  const writer = (config as { writer?: (data: unknown) => void } | undefined)?.writer;
  if (writer) {
    writer({
      type: StreamMessageType.SANDBOX_DIFF,
      data: {
        changes,
        modifiedCount,
        totalCount: changes.length,
      },
    });
  }

  return {
    sandboxChanges: changes,
    timestamp: new Date(),
  };
}
