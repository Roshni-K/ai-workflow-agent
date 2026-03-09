/**
 * NODE: applyPatch
 * Writes generated files to thread-specific SANDBOX (isolated copy of target repo)
 *
 * SANDBOX ISOLATION:
 * - Each thread_id gets its own sandbox directory under .aura/sandboxes/
 * - Sandbox is created by copying target repo (not current aura working dir)
 * - .git directory is preserved to track changes via git diff
 * - Changes are committed locally for tracking but NEVER pushed
 *
 * WORKFLOW:
 * 1. Create/reuse sandbox for thread_id (one-time copy from target repo)
 * 2. Write patch files to sandbox
 * 3. Stage changes in sandbox git for tracking
 * 4. Later nodes (validation, ship) will read from sandbox
 *
 * NOTE: Target repo is NEVER modified - all work happens in isolated sandbox
 */

import type { CodingStateType } from '@/agents/graphs/coding/state';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import fs from 'fs/promises';
import path from 'path';
import chalk from 'chalk';
import { exec } from 'child_process';
import { promisify } from 'util';
import { initializeSandboxGit } from '@/agents/utils/sandbox-utils';
import { resolveRepoPath, urlToRepoName } from '@/lib/repo-manager';
import { ProgressTracker } from '@/agents/utils/progress-tracker';
import { StatusIcon } from '@/agents/utils/status-writer';
import * as texts from '@/lib/constants/texts';

const execAsync = promisify(exec);

const SANDBOX_BASE = path.join(process.cwd(), '.aura', 'sandboxes');

/**
 * Get or create thread-specific sandbox directory
 * Creates isolated copy from target repo (not current aura working directory)
 *
 * ISOLATION DESIGN:
 * - Sandbox persists across all steps in a coding session (same thread_id)
 * - First access: copies entire target repo to .aura/sandboxes/<thread_id>/
 * - Subsequent accesses: reuses existing sandbox
 * - .git directory included to enable git diff tracking
 */
async function getSandboxDir(threadId: string, repoUrl?: string | null): Promise<string> {
  const sandboxDir = path.join(SANDBOX_BASE, threadId);

  // Check if sandbox already exists
  try {
    await fs.access(sandboxDir);
    return sandboxDir;
  } catch {
    // Sandbox doesn't exist - create it by copying target repo
    console.log(chalk.gray(`Creating sandbox for thread ${threadId}...`));
    console.log(chalk.gray(`Repository: ${repoUrl}`));

    // Convert GitHub URL to directory name (e.g., https://github.com/owner/repo → owner-repo)
    const repoName = urlToRepoName(repoUrl);

    // Resolve repository path from name
    const targetRepoDir = await resolveRepoPath(repoName);


    // Create sandbox directory
    await fs.mkdir(sandboxDir, { recursive: true });

    // Copy relevant files from target repo (excluding build artifacts)
    // CRITICAL: .git is included to enable git diff tracking for PR creation
    await copyDirectory(targetRepoDir, sandboxDir, [
      'node_modules',
      '.aura',
      '.aura-repo.json',
      'dist',
      'build',
      '.next',
      'coverage',
    ]);

    console.log(chalk.green(`✓ Sandbox created: ${sandboxDir}`));

    // Initialize git baseline commit to track future changes
    await initializeSandboxGit(sandboxDir);

    return sandboxDir;
  }
}

/**
 * Copy directory recursively, excluding certain paths
 */
async function copyDirectory(src: string, dest: string, exclude: string[]): Promise<void> {
  const entries = await fs.readdir(src, { withFileTypes: true });

  for (const entry of entries) {
    if (exclude.includes(entry.name)) continue;

    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    if (entry.isDirectory()) {
      await fs.mkdir(destPath, { recursive: true });
      await copyDirectory(srcPath, destPath, exclude);
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

export async function applyPatchNode(
  state: CodingStateType,
  config?: LangGraphRunnableConfig
): Promise<Partial<CodingStateType>> {
  const { currentPatch, threadId, selectedRepo } = state;

  if (!currentPatch?.files || currentPatch.files.length === 0) {
    throw new Error('No patch to apply');
  }

  if (!threadId) {
    throw new Error('threadId required for sandbox isolation');
  }

  if (!selectedRepo) {
    throw new Error('Repository selection is required. Please select a repository from the dropdown.');
  }

  console.log(chalk.blue(`\n📝 Applying patch to SANDBOX (thread: ${threadId})...`));
  console.log(chalk.gray(`Repository: ${selectedRepo}`));

  const tracker = new ProgressTracker(
    config,
    `apply_patch_${threadId}`,
    texts.PROGRESS_APPLY_PATCH_RUNNING,
    StatusIcon.WRITE
  );

  const sandboxId = tracker.start(texts.PROGRESS_APPLY_PATCH_PREPARING_SANDBOX, {
    threadId,
    repository: selectedRepo,
    filesCount: currentPatch.files.length,
  });

  const sandboxDir = await getSandboxDir(threadId, selectedRepo);

  tracker.complete(sandboxId, {
    sandboxPath: sandboxDir,
    sandboxReused: true,
  });

  const writeId = tracker.start(texts.PROGRESS_APPLY_PATCH_WRITING_FILES, {
    totalFiles: currentPatch.files.length,
    files: currentPatch.files.map((f) => ({
      file: f.path,
      action: f.action,
      score: 1.0,
    })),
  });
  const writePromises = currentPatch.files.map(async (file) => {
    try {
      const sandboxPath = path.join(sandboxDir, file.path);

      // Handle file deletion (content === null) from sandbox
      if (file.content === null) {
        try {
          await fs.unlink(sandboxPath);
          return { success: true, path: file.path, action: 'delete' };
        } catch (error) {
          // File might not exist - that's ok for deletions
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
            return { success: true, path: file.path, action: 'delete', skipped: true };
          }
          throw error;
        }
      }

      // Handle file creation/modification
      const content = file.content || '';

      await fs.mkdir(path.dirname(sandboxPath), { recursive: true });
      await fs.writeFile(sandboxPath, content, 'utf-8');
      return { success: true, path: file.path, action: 'write' };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.log(chalk.red(`  ✗ Failed ${file.path}: ${errorMessage}`));
      return { success: false, path: file.path, error: errorMessage };
    }
  });

  const results = await Promise.all(writePromises);
  const failures = results.filter((r) => !r.success);

  if (failures.length > 0) {
    console.log(chalk.yellow(`\n⚠️  ${failures.length} file(s) failed to write`));
    tracker.complete(writeId, {
      filesWritten: results.filter((r) => r.success).length,
      filesFailed: failures.length,
      failedFiles: failures.map((f) => f.path),
    });
  } else {
    tracker.complete(writeId, {
      filesWritten: results.length,
      filesFailed: 0,
    });
  }

  const gitId = tracker.start(texts.PROGRESS_APPLY_PATCH_STAGING_GIT, {
    operation: 'git add -A',
  });

  console.log(chalk.gray('\n📝 Staging changes in sandbox git...'));
  try {
    await execAsync('git add -A', { cwd: sandboxDir });
    console.log(chalk.green('✓ Changes staged in sandbox git\n'));
    tracker.complete(gitId, {
      staged: true,
    });
  } catch (error) {
    console.log(chalk.yellow(`⚠️  Warning: Failed to stage changes: ${error}\n`));
    tracker.fail(gitId, {
      error: error instanceof Error ? error.message : String(error),
    });
  }

  console.log(chalk.yellow(`\n📦 Sandbox: ${sandboxDir}`));
  console.log(chalk.gray('Next: Validation will run in sandbox. Target repo remains untouched.\n'));

  return {
    sandboxDir, // Store sandbox path in state for validation and ship nodes
    timestamp: new Date(),
  };
}
