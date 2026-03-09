/**
 * GitHub Tools
 *
 * LangChain tools for GitHub operations:
 * - Create pull requests
 * - Get PR details
 */

export { createPRTool, getPRTool } from './tools';
export type { GitHubConfig, Patch, PatchFile, PRMetadata, PRResult } from './types';

import { createPRTool, getPRTool } from './tools';

export const githubTools = [createPRTool, getPRTool];
