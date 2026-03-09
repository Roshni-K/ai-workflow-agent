/**
 * Glob Tool
 *
 * Find files matching glob patterns in local or remote repositories.
 * Supports both local filesystem operations and remote GitHub API operations.
 */

import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { parseTarget, searchFilesInRepo } from '@/agents/utils/repository-resolver';

/**
 * Glob tool for finding files by pattern
 *
 * @example
 * ```typescript
 * const result = await globTool.invoke({
 *   pattern: "src/**\/*.ts",
 *   ignore: ["**\/node_modules/**", "**\/*.test.ts"]
 * });
 * ```
 */
export const globTool = tool(
  async ({ pattern, target, ignore, maxResults }) => {
    try {
      // Require explicit target parameter
      if (!target) {
        throw new Error('No target repository specified. Pass target parameter explicitly.');
      }
      const repoContext = await parseTarget(target);

      // Search files in local or remote repository
      const files = await searchFilesInRepo(repoContext, pattern, {
        ignore: ignore || ['**/node_modules/**', '**/dist/**', '**/.git/**'],
        maxResults,
      });

      if (files.length === 0) {
        return `No files found matching pattern: ${pattern} in ${repoContext.type} repository`;
      }

      // Limit results if specified
      const limitedFiles = maxResults ? files.slice(0, maxResults) : files;

      const repoInfo =
        repoContext.type === 'remote'
          ? `Repository: ${repoContext.owner}/${repoContext.repo} (${repoContext.branch})\n`
          : `Repository: ${repoContext.localPath}\n`;

      const result = repoInfo + limitedFiles.join('\n');
      const truncated = maxResults && files.length > maxResults;

      return result + (truncated ? `\n\n... (${files.length - maxResults} more files)` : '');
    } catch (error) {
      if (error instanceof Error) {
        if (error.message?.includes('No target repository specified')) {
          return `Error: ${error.message}`;
        }
        return `Error finding files: ${error.message}`;
      }
      return `Error finding files: ${String(error)}`;
    }
  },
  {
    name: 'glob',
    description:
      'Find files matching glob patterns in target repository (local path or GitHub URL). Returns a list of file paths. Supports ** for recursive directories and * for wildcards. Works with both local repositories and remote GitHub repositories via API.',
    schema: z.object({
      pattern: z.string().describe('Glob pattern to match (e.g., "**/*.ts", "src/**/*.{js,tsx}")'),
      target: z
        .string()
        .optional()
        .describe(
          'Target repository: local path (e.g., /path/to/repo) or GitHub URL (e.g., https://github.com/owner/repo). Defaults to TARGET_ACTIVE_REPOSITORY cloned path.'
        ),
      ignore: z
        .array(z.string())
        .optional()
        .describe('Glob patterns to ignore (defaults to node_modules, dist, .git)'),
      maxResults: z.number().optional().describe('Maximum number of results to return'),
    }),
  }
);
