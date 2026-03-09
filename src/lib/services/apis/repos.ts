/**
 * Repository API Service
 *
 * Wrapper functions for repository-related API calls.
 */

import { http, type ApiResponse } from './client';

export interface RepoInfo {
  name: string;
  path: string;
  url?: string;
  branch?: string;
  status?: 'ready' | 'indexing' | 'failed';
  jobId?: string;
  lastIndexed?: string;
}

export interface ListReposData {
  repos: RepoInfo[];
  activeRepoUrl: string | null;
}

export interface CloneRepoData {
  success: boolean;
  repoPath: string;
  repoName: string;
  jobId: string;
  synced?: boolean;
  message?: string;
}

/**
 * List all cloned repositories
 */
export async function listRepos(): Promise<ApiResponse<ListReposData>> {
  return http.get<ListReposData>('/repos/list');
}

/**
 * Clone a GitHub repository
 */
export async function cloneRepo(
  githubUrl: string,
  branch?: string
): Promise<ApiResponse<CloneRepoData>> {
  return http.post<CloneRepoData>('/repos/clone', {
    githubUrl,
    branch: branch || undefined,
  });
}
