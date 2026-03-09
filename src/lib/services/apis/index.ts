/**
 * API Services
 *
 * Centralized wrapper functions for all API calls.
 */

// Common client and types
export { http, type ApiResponse } from './client';

// Repository operations
export { listRepos, cloneRepo } from './repos';
export type { RepoInfo, ListReposData, CloneRepoData } from './repos';

// Indexing operations
export {
  getJobs,
  syncIndex,
  fullReindex,
  cleanIndex,
  getIndexStatus,
} from './indexing';
export type {
  JobData,
  CleanData,
  IndexStatusData,
  JobsData,
} from './indexing';

// Agent operations
export { startChat, resumeChat } from './agent';
