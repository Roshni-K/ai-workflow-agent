/**
 * Sandbox utility functions for git diff operations
 *
 * SANDBOX WORKFLOW:
 * 1. applyPatch creates sandbox (one-time copy of target repo with .git)
 * 2. initializeSandboxGit creates baseline commit for tracking
 * 3. Each code generation step modifies files and stages them (git add)
 * 4. getSandboxChangesAsPatch reads git diff to build complete patch
 * 5. ship node creates PR via GitHub API using the complete patch
 *
 * WHY GIT TRACKING:
 * - Allows aggregating changes across multiple plan steps
 * - Enables clean diff generation for PR creation
 * - No need to manually track which files changed
 * - Git diff captures exact line changes for review
 */

import { exec, spawn } from 'child_process';
import { promisify } from 'util';
import path from 'path';
import { existsSync, readFileSync } from 'fs';
import { rm } from 'fs/promises';
import type { Patch } from '@/agents/types/contracts';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { traceFunction } from '@/agents/services/tracing';
import { SPAN_NAMES, createValidationCommandSpanName } from '@/agents/services/tracing/constants';
import { shouldRunCommand } from '@/agents/constants';
import { refreshRemoteAuth } from '@/lib/repo-manager';

const execAsync = promisify(exec);

export interface SandboxDiffFile {
  path: string;
  status: 'added' | 'modified' | 'deleted';
  sandboxPath: string;
}

/**
 * Simple sandbox command runner - just executes npm commands and returns results
 */
export interface SandboxCommandResult {
  success: boolean;
  output: string;
  errors: string;
  command: string;
}

/**
 * Initialize git tracking in sandbox directory
 * If .git exists (copied from target), creates a baseline commit to track future changes
 * If .git doesn't exist, initializes a new repo
 *
 * @param sandboxDir - Path to sandbox directory
 */
export async function initializeSandboxGit(sandboxDir: string): Promise<void> {
  try {
    const gitPath = path.join(sandboxDir, '.git');

    // If .git doesn't exist, initialize new repo
    if (!existsSync(gitPath)) {
      await execAsync('git init', { cwd: sandboxDir });
      console.log('[initializeSandboxGit] Git initialized in sandbox');
    } else {
      console.log('[initializeSandboxGit] Using existing git from target repo');
    }

    // Check if we already have a baseline commit
    try {
      const { stdout: status } = await execAsync('git status --porcelain', {
        cwd: sandboxDir,
      });

      // If there are no changes, we already have a baseline
      if (!status.trim()) {
        console.log('[initializeSandboxGit] Sandbox already has baseline commit');
        return;
      }
    } catch {
      // No commits yet, or error - proceed with baseline commit
    }

    // Create baseline commit to track all future changes from this point
    await execAsync('git add -A', { cwd: sandboxDir });
    await execAsync('git commit -m "Sandbox baseline - track changes from this point" --allow-empty', {
      cwd: sandboxDir,
    });

    console.log('[initializeSandboxGit] Baseline commit created in sandbox');
  } catch (error) {
    console.error('[initializeSandboxGit] Error initializing git:', error);
  }
}

/**
 * Get all changed files in sandbox using git status
 * This shows what has changed since the initial commit
 *
 * @param sandboxDir - Path to sandbox directory
 * @returns Array of changed files with their paths and status
 */
export async function getSandboxChangedFiles(sandboxDir: string): Promise<SandboxDiffFile[]> {
  try {
    // Get git status to find all changes
    const { stdout: statusOutput } = await execAsync('git status --porcelain', {
      cwd: sandboxDir,
      maxBuffer: 10 * 1024 * 1024,
    });

    const changedFiles: SandboxDiffFile[] = [];
    const lines = statusOutput
      .trim()
      .split('\n')
      .filter((line: string) => line.trim());

    for (const line of lines) {
      if (!line.trim()) continue;

      // Git status format: "XY filename" - XY are 2 chars, then space, then filename
      const statusCode = line.substring(0, 2);
      const filePath = line.substring(3);

      let status: 'added' | 'modified' | 'deleted';

      if (statusCode.includes('D')) {
        status = 'deleted';
      } else if (statusCode.includes('A') || statusCode.includes('?')) {
        status = 'added';
      } else {
        status = 'modified';
      }

      changedFiles.push({
        path: filePath,
        status,
        sandboxPath: path.join(sandboxDir, filePath),
      });
    }

    return changedFiles;
  } catch (error) {
    console.error('[getSandboxChangedFiles] Error getting sandbox changes:', error);
    return [];
  }
}

/**
 * Get all files from sandbox that should be included in validation
 * This returns all modified and new files (not deleted files)
 *
 * @param sandboxDir - Path to sandbox directory
 * @returns Array of file paths that should be validated
 */
export async function getSandboxFilesForValidation(sandboxDir: string): Promise<string[]> {
  const changedFiles = await getSandboxChangedFiles(sandboxDir);

  // Only validate added and modified files (not deleted)
  return changedFiles.filter((file: SandboxDiffFile) => file.status !== 'deleted').map((file: SandboxDiffFile) => file.sandboxPath);
}

/**
 * Get full diff of all changes in sandbox
 * Shows diff between initial commit and current state
 *
 * @param sandboxDir - Path to sandbox directory
 * @returns Full git diff output
 */
export async function getSandboxDiff(sandboxDir: string): Promise<string> {
  try {
    // Get diff of all changes (staged + unstaged)
    const { stdout: diff } = await execAsync('git diff HEAD', {
      cwd: sandboxDir,
      maxBuffer: 10 * 1024 * 1024,
    });
    return diff;
  } catch (error) {
    console.error('[getSandboxDiff] Error getting sandbox diff:', error);
    return '';
  }
}

/**
 * Get list of all changed file paths in sandbox
 * Useful for PR creation
 *
 * @param sandboxDir - Path to sandbox directory
 * @returns Array of file paths (relative to sandbox root)
 */
export async function getSandboxChangedFilePaths(sandboxDir: string): Promise<string[]> {
  const changedFiles = await getSandboxChangedFiles(sandboxDir);
  return changedFiles.map((file: SandboxDiffFile) => file.path);
}

/**
 * Get all sandbox changes as a Patch object with file contents
 * This is the main function used by ship node for PR creation
 *
 * IMPORTANT: This captures ALL changes made across ALL plan steps,
 * not just the current step. This ensures the PR includes complete
 * implementation.
 *
 * @param sandboxDir - Path to sandbox directory
 * @returns Patch object with all changed files and their contents
 */
export async function getSandboxChangesAsPatch(sandboxDir: string): Promise<Patch> {
  const changedFiles = await getSandboxChangedFiles(sandboxDir);

  const patch: Patch = {
    files: [],
    diff: '',
    explanation: `All changes from sandbox (${changedFiles.length} files)`,
  };

  for (const file of changedFiles) {
    if (file.status === 'deleted') {
      patch.files.push({
        path: file.path,
        action: 'delete',
        content: null,
      });
    } else {
      try {
        const content = readFileSync(file.sandboxPath, 'utf-8');
        patch.files.push({
          path: file.path,
          action: file.status === 'added' ? 'create' : 'update',
          content,
        });
      } catch (error) {
        console.error(`[getSandboxChangesAsPatch] Error reading ${file.path}:`, error);
      }
    }
  }

  return patch;
}

/**
 * Sync sandbox with remote repository
 * Used before PR creation to detect potential merge conflicts
 *
 * WORKFLOW NOTE: We only fetch, not pull/merge, since:
 * 1. Sandbox has uncommitted changes that we want to preserve
 * 2. Actual PR creation happens via GitHub API (not git push)
 * 3. This is just a safety check to warn about conflicts
 *
 * @param sandboxDir - Path to sandbox directory
 * @param baseBranch - Base branch to sync with (default: master)
 * @returns true if sync successful, false otherwise
 */
export async function syncSandboxWithRemote(sandboxDir: string, baseBranch: string = 'master'): Promise<boolean> {
  try {
    console.log('[syncSandboxWithRemote] Fetching latest changes from remote...');

    // Refresh auth token before fetching (installation tokens are short-lived)
    try {
      const { stdout: remoteUrl } = await execAsync('git remote get-url origin', { cwd: sandboxDir });
      const ownerMatch = remoteUrl.match(/github\.com[/:]([^/]+)\//);
      if (ownerMatch) {
        await refreshRemoteAuth(sandboxDir, ownerMatch[1]);
      }
    } catch (tokenError) {
      console.warn('[syncSandboxWithRemote] Failed to refresh remote auth, fetch may fail:', tokenError);
    }

    // Fetch latest changes (don't pull since we may have uncommitted changes)
    await execAsync('git fetch origin', {
      cwd: sandboxDir,
    });

    console.log(`[syncSandboxWithRemote] Fetched latest from origin/${baseBranch}`);
    return true;
  } catch (error) {
    console.error('[syncSandboxWithRemote] Error syncing with remote:', error);
    return false;
  }
}

/**
 * Clean up sandbox directory
 * Removes the entire sandbox directory for fresh regeneration
 *
 * @param sandboxDir - Path to sandbox directory
 */
export async function cleanupSandbox(sandboxDir: string): Promise<void> {
  try {
    await rm(sandboxDir, { recursive: true, force: true });
    console.log(`[cleanupSandbox] Sandbox cleaned: ${sandboxDir}`);
  } catch (error) {
    console.error(`[cleanupSandbox] Error cleaning sandbox:`, error);
    throw error;
  }
}

/**
 * Install dependencies in sandbox - smart install based on changes
 * 
 * @param sandboxDir - Path to sandbox directory
 * @returns Command execution result
 */
export async function installSandboxDependencies(
  sandboxDir: string,
  config?: LangGraphRunnableConfig
): Promise<SandboxCommandResult> {
  const packageJsonPath = path.join(sandboxDir, 'package.json');
  const nodeModulesPath = path.join(sandboxDir, 'node_modules');
  
  // Check if package.json exists
  if (!existsSync(packageJsonPath)) {
    return {
      success: false,
      output: '',
      errors: 'No package.json found, skipping dependency install',
      command: 'npm install',
    };
  }

  // If node_modules doesn't exist, always install
  if (!existsSync(nodeModulesPath)) {
    console.log('[installSandboxDependencies] node_modules not found, running npm install');
    const startTime = new Date().getTime();
    console.log("NPM INSTALL STARTED", startTime);

    // runSandboxCommand will create the "NPM INSTALL" span
    const result = await runSandboxCommand(sandboxDir, 'npm install --include=dev', config);
    const endTime = new Date().getTime();
    console.log("NPM INSTALL ENDED", endTime);
    const latencyMs = endTime - startTime;
    console.log("NPM INSTALL COMPLETED", endTime, `(latency: ${latencyMs} ms)`);

    return result;
  }

  // If node_modules exists, check if package.json has changed
  const sandboxDiff = await getSandboxDiff(sandboxDir);
  const hasPackageJsonChanges = sandboxDiff.includes('diff --git a/package.json b/package.json') ||
                                sandboxDiff.includes('diff --git a/package-lock.json b/package-lock.json') ||
                                sandboxDiff.includes('diff --git a/yarn.lock b/yarn.lock');

  if (hasPackageJsonChanges) {
    console.log('[installSandboxDependencies] package.json/lock files changed, running npm install');
    // runSandboxCommand will create the "NPM INSTALL" span
    return await runSandboxCommand(sandboxDir, 'npm install --include=dev', config);
  }

  // Dependencies already installed and no changes detected
  console.log('[installSandboxDependencies] Dependencies already installed and no package changes detected, skipping npm install');
  
  return {
    success: true,
    output: 'Dependencies already installed, no changes detected',
    errors: '',
    command: 'npm install (skipped)',
  };
}

/**
 * Run npm command in sandbox and capture output
 * 
 * @param sandboxDir - Path to sandbox directory
 * @param command - npm command to run (e.g., 'npm run lint')
 * @returns Command execution result
 */
export const runSandboxCommand = traceFunction(
  (
    sandboxDir: string,
    command: string,
    _config?: LangGraphRunnableConfig
  ): Promise<SandboxCommandResult> => {
    return new Promise((resolve) => {
      console.log(`[SandboxCommand] Running: ${command} in ${sandboxDir}`);
      
      const [cmd, ...args] = command.split(' ');
      const child = spawn(cmd, args, {
        cwd: sandboxDir,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      
      let output = '';
      let errors = '';
      
      child.stdout?.on('data', (data) => {
        output += data.toString();
      });
      
      child.stderr?.on('data', (data) => {
        errors += data.toString();
      });
      
      // Set timeout
      const timeout = setTimeout(() => {
        child.kill('SIGTERM');
        resolve({
          success: false,
          output,
          errors: errors + '\nCommand timed out after 5 minutes',
          command,
        });
      }, 300000); // 5 minutes max
      
      child.on('close', (code) => {
        clearTimeout(timeout);
        const success = code === 0;
        
        // For failed commands, combine stdout and stderr as potential error sources
        // since some tools (like astro check) write errors to stdout
        const combinedErrors = success ? errors : `${errors}${errors && output ? '\n' : ''}${output}`.trim();
        
        resolve({
          success,
          output,
          errors: combinedErrors,
          command,
        });
      });
      
      child.on('error', (error) => {
        clearTimeout(timeout);
        resolve({
          success: false,
          output,
          errors: error.message,
          command,
        });
      });
    });
  },
  (sandboxDir, command) => {
    // Extract command intent for better span naming
    const commandLower = command.toLowerCase();
    if (commandLower.includes('install')) {
      return SPAN_NAMES.NPM_INSTALL;
    } else if (commandLower.includes('lint')) {
      return SPAN_NAMES.NPM_LINT;
    } else if (commandLower.includes('build')) {
      return SPAN_NAMES.NPM_BUILD;
    } else if (commandLower.includes('test')) {
      return SPAN_NAMES.NPM_TEST;
    }
    // Fallback to first word if no match
    return createValidationCommandSpanName(command);
  },
  (sandboxDir, command) => ({
    sandboxDir,
    operation: command,
  })
);

/**
 * Run lint command in sandbox (assumes dependencies already installed)
 * Only runs if configured for the repository in REPO_VALIDATION_CONFIG
 */
export function runSandboxLint(
  sandboxDir: string,
  repoUrl: string | null | undefined,
  config?: LangGraphRunnableConfig
): Promise<SandboxCommandResult> {
  if (!shouldRunCommand(repoUrl, 'lint')) {
    return Promise.resolve({
      success: true,
      output: '',
      errors: '',
      command: 'npm run lint (skipped - not configured for this repository)',
    });
  }
  return runSandboxCommand(sandboxDir, 'npm run lint', config);
}

/**
 * Run build command in sandbox (assumes dependencies already installed)
 * Only runs if configured for the repository in REPO_VALIDATION_CONFIG
 */
export function runSandboxBuild(
  sandboxDir: string,
  repoUrl: string | null | undefined,
  config?: LangGraphRunnableConfig
): Promise<SandboxCommandResult> {
  if (!shouldRunCommand(repoUrl, 'build')) {
    return Promise.resolve({
      success: true,
      output: '',
      errors: '',
      command: 'npm run build (skipped - not configured for this repository)',
    });
  }
  return runSandboxCommand(sandboxDir, 'npm run build', config);
}

/**
 * Run test command in sandbox (assumes dependencies already installed)
 * Only runs if configured for the repository in REPO_VALIDATION_CONFIG
 */
export function runSandboxTest(
  sandboxDir: string,
  repoUrl: string | null | undefined
): Promise<SandboxCommandResult> {
  if (!shouldRunCommand(repoUrl, 'test')) {
    return Promise.resolve({
      success: true,
      output: '',
      errors: '',
      command: 'npm run test (skipped - not configured for this repository)',
    });
  }
  return runSandboxCommand(sandboxDir, 'npm run test');
}
