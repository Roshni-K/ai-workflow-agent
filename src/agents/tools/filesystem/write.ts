/**
 * Write File Tool
 *
 * Write content to files in the filesystem.
 * Supports three modes: overwrite, append, and create (fail if exists).
 * Note: Currently only supports local repositories. Remote repository writes are not supported.
 */

import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { writeFile, appendFile, access, mkdir } from 'fs/promises';
import { resolve as resolvePath, dirname, isAbsolute } from 'path';
import { constants } from 'fs';
import { parseTarget } from '@/agents/utils/repository-resolver';

/**
 * Write file tool for creating/updating files
 *
 * @example
 * ```typescript
 * // Create or overwrite file
 * const result = await writeFileTool.invoke({
 *   path: "./workspace/research.md",
 *   content: "# Research Findings\n\nThis is the analysis...",
 *   mode: "overwrite"
 * });
 * ```
 *
 * @example
 * ```typescript
 * // Append to existing file
 * const result = await writeFileTool.invoke({
 *   path: "./workspace/todo.md",
 *   content: "\n- [ ] Additional task",
 *   mode: "append"
 * });
 * ```
 *
 * @example
 * ```typescript
 * // Create new file (fail if exists)
 * const result = await writeFileTool.invoke({
 *   path: "./workspace/plan.md",
 *   content: "# Execution Plan\n\n## Step 1\n...",
 *   mode: "create"
 * });
 * ```
 */
export const writeFileTool = tool(
  async ({ path, target, content, mode = 'overwrite' }) => {
    try {
      // Require explicit target parameter
      if (!target) {
        throw new Error('No target repository specified. Pass target parameter explicitly.');
      }
      const repoContext = await parseTarget(target);

      // Only support local repositories for writes
      if (repoContext.type === 'remote') {
        return `Error: Write operations are not supported for remote repositories (${target}). Only local repositories can be modified. To write to a remote repository, clone it locally first.`;
      }

      // Resolve path relative to repository root
      const absolutePath = isAbsolute(path) ? path : resolvePath(repoContext.localPath!, path);

      const directory = dirname(absolutePath);

      // Ensure directory exists
      try {
        await mkdir(directory, { recursive: true });
      } catch (error) {
        // Ignore if directory already exists
        if (error && typeof error === 'object' && 'code' in error) {
          const nodeError = error as NodeJS.ErrnoException;
          if (nodeError.code !== 'EEXIST') {
            throw error;
          }
        } else {
          throw error;
        }
      }

      // Handle different modes
      switch (mode) {
        case 'create': {
          // Check if file already exists
          try {
            await access(absolutePath, constants.F_OK);
            return `Error: File already exists: ${path}. Use mode 'overwrite' to replace it.`;
          } catch {
            // File doesn't exist, proceed with creation
            await writeFile(absolutePath, content, 'utf-8');
            return `File created successfully: ${path} (${content.length} characters)`;
          }
        }

        case 'append': {
          // Append to existing file or create if doesn't exist
          await appendFile(absolutePath, content, 'utf-8');
          return `Content appended successfully to: ${path} (${content.length} characters added)`;
        }

        case 'overwrite':
        default: {
          // Overwrite existing file or create new
          await writeFile(absolutePath, content, 'utf-8');
          return `File written successfully: ${path} (${content.length} characters)`;
        }
      }
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error) {
        const nodeError = error as NodeJS.ErrnoException;
        if (nodeError.code === 'EISDIR') {
          return `Error: Path is a directory, not a file: ${path}`;
        }
        if (nodeError.code === 'EACCES') {
          return `Error: Permission denied: ${path}`;
        }
        if (nodeError.code === 'ENOSPC') {
          return `Error: No space left on device: ${path}`;
        }
      }
      if (error instanceof Error) {
        if (error.message?.includes('No target repository specified')) {
          return `Error: ${error.message}`;
        }
        return `Error writing file: ${error.message}`;
      }
      return `Error writing file: ${String(error)}`;
    }
  },
  {
    name: 'write_file',
    description:
      'Write content to a file in target repository (local path only). Supports three modes: overwrite (default, replaces file), append (adds to end), and create (fails if file exists). Automatically creates parent directories. Note: Remote repository writes are not supported.',
    schema: z.object({
      path: z.string().describe('File path to write to (relative to repository root)'),
      target: z
        .string()
        .optional()
        .describe(
          'Target repository: local path only (e.g., /path/to/repo). Remote GitHub URLs are not supported for writes. Defaults to TARGET_ACTIVE_REPOSITORY cloned path.'
        ),
      content: z.string().describe('Content to write to the file'),
      mode: z
        .enum(['overwrite', 'append', 'create'])
        .default('overwrite')
        .describe(
          'Write mode: overwrite (replace file, default), append (add to end), create (fail if exists)'
        ),
    }),
  }
);
