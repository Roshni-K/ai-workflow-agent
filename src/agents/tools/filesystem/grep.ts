/**
 * Grep Tool
 *
 * Search file contents using regex patterns in local or remote repositories.
 * For local repos: Uses ripgrep (rg) for fast, efficient searching with smart defaults.
 * For remote repos: Uses GitHub Code Search API.
 */

import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { parseTarget, grepInRepo } from '@/agents/utils/repository-resolver';

/**
 * Grep tool for searching file contents
 *
 * @example
 * ```typescript
 * const result = await grepTool.invoke({
 *   pattern: "function.*search",
 *   path: "./src",
 *   ignoreCase: true
 * });
 * ```
 */
export const grepTool = tool(
  async ({ pattern, target, ignoreCase, fileGlob, maxResults }) => {
    try {
      // Require explicit target parameter
      if (!target) {
        throw new Error('No target repository specified. Pass target parameter explicitly.');
      }
      const repoContext = await parseTarget(target);

      // Search in local or remote repository
      const results = await grepInRepo(repoContext, pattern, {
        filePattern: fileGlob,
        ignoreCase,
        maxResults: maxResults || 100,
      });

      if (results.length === 0) {
        return `No matches found for pattern: ${pattern} in ${repoContext.type} repository`;
      }

      // Format results
      const repoInfo =
        repoContext.type === 'remote'
          ? `Repository: ${repoContext.owner}/${repoContext.repo} (${repoContext.branch})\n`
          : `Repository: ${repoContext.localPath}\n`;

      const formattedResults = results
        .map((result) => `${result.file}:${result.line}: ${result.content}`)
        .join('\n');

      const truncated = maxResults && results.length >= maxResults;
      const truncationNote = truncated ? `\n\n... (results limited to ${maxResults} matches)` : '';

      return repoInfo + formattedResults + truncationNote;
    } catch (error) {
      if (error instanceof Error) {
        if (error.message?.includes('No target repository specified')) {
          return `Error: ${error.message}`;
        }
        return `Error searching: ${error.message}`;
      }
      return `Error searching: ${String(error)}`;
    }
  },
  {
    name: 'grep',
    description:
      'Search for text patterns in files from target repository (local path or GitHub URL). Returns matching lines with file paths and line numbers. Works with both local repositories (using ripgrep) and remote GitHub repositories (using GitHub Code Search API).',
    schema: z.object({
      pattern: z.string().describe('Text pattern to search for'),
      target: z
        .string()
        .optional()
        .describe(
          'Target repository: local path (e.g., /path/to/repo) or GitHub URL (e.g., https://github.com/owner/repo). Defaults to TARGET_ACTIVE_REPOSITORY cloned path.'
        ),
      ignoreCase: z.boolean().optional().default(false).describe('Case-insensitive search'),
      fileGlob: z
        .string()
        .optional()
        .describe('Glob pattern to filter files (e.g., "*.ts", "*.{js,tsx}")'),
      maxResults: z
        .number()
        .optional()
        .describe('Maximum number of results to return (default: 100)'),
    }),
  }
);
