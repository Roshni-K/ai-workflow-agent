/**
 * Read File Tool
 *
 * Read file contents from the filesystem or remote repository.
 * Supports optional line range reading for large files.
 * Can operate on local repositories or remote GitHub repositories via API.
 */

import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { parseTarget, readFromRepo } from '@/agents/utils/repository-resolver';

/**
 * Read file tool for accessing file contents
 *
 * @example
 * ```typescript
 * const result = await readFileTool.invoke({
 *   path: "./src/services/context-manager/index.ts"
 * });
 * ```
 *
 * @example
 * ```typescript
 * // Read specific line range
 * const result = await readFileTool.invoke({
 *   path: "./src/types/contracts.ts",
 *   lineStart: 10,
 *   lineEnd: 50
 * });
 * ```
 */
export const readFileTool = tool(
  async ({ path, target, lineStart, lineEnd }) => {
    try {
      // Require explicit target parameter
      if (!target) {
        throw new Error('No target repository specified. Pass target parameter explicitly.');
      }
      const repoContext = await parseTarget(target);

      // Read file content from local or remote repository
      const content = await readFromRepo(repoContext, path);

      // If no line range specified, return full content
      if (!lineStart && !lineEnd) {
        return content;
      }

      // Split into lines for range reading
      const lines = content.split('\n');

      // Validate line numbers
      const start = lineStart ? Math.max(1, lineStart) : 1;
      const end = lineEnd ? Math.min(lines.length, lineEnd) : lines.length;

      if (start > lines.length) {
        return `Error: lineStart (${start}) exceeds file length (${lines.length} lines)`;
      }

      // Extract line range (convert to 0-indexed)
      const selectedLines = lines.slice(start - 1, end);

      // Return with line numbers
      return selectedLines.map((line, index) => `${start + index}: ${line}`).join('\n');
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error) {
        const nodeError = error as NodeJS.ErrnoException;
        if (nodeError.code === 'ENOENT') {
          return `Error: File not found: ${path}`;
        }
        if (nodeError.code === 'EISDIR') {
          return `Error: Path is a directory, not a file: ${path}`;
        }
        if (nodeError.code === 'EACCES') {
          return `Error: Permission denied: ${path}`;
        }
      }
      if (error instanceof Error) {
        if (error.message?.includes('No target repository specified')) {
          return `Error: ${error.message}`;
        }
        return `Error reading file: ${error.message}`;
      }
      return `Error reading file: ${String(error)}`;
    }
  },
  {
    name: 'read_file',
    description:
      'Read file contents from target repository (local path or GitHub URL). Can read entire files or specific line ranges. Returns file content as text. Supports both local repositories and remote GitHub repositories via API.',
    schema: z.object({
      path: z.string().describe('File path to read (relative to repository root)'),
      target: z
        .string()
        .describe(
          'Target repository: local path (e.g., /path/to/repo) or GitHub URL (e.g., https://github.com/owner/repo). REQUIRED.'
        ),
      lineStart: z
        .number()
        .optional()
        .describe('Starting line number (1-indexed, inclusive). Omit to read from beginning.'),
      lineEnd: z
        .number()
        .optional()
        .describe('Ending line number (1-indexed, inclusive). Omit to read to end of file.'),
    }),
  }
);
