/**
 * Indexing API Service
 *
 * Wrapper functions for indexing-related API calls.
 */

import { http, type ApiResponse } from './client';
import type { IndexJobStatus } from '@/lib/index-job-tracker';

export interface JobData {
  jobId: string;
}

export interface CleanData {
  success: boolean;
  deletedChunks: number;
}

export interface IndexStatusData {
  filesIndexed: number;
  chunksCreated: number;
  chunksAdded: number;
  chunksDeleted: number;
  activeJobId?: string;
  activeJobDuration?: number;
}

export interface JobsData {
  jobs: IndexJobStatus[];
}

/**
 * Get all index jobs history
 */
export async function getJobs(): Promise<ApiResponse<JobsData>> {
  return http.get<JobsData>('/index/jobs');
}

export async function syncIndex(repoPath?: string): Promise<ApiResponse<JobData>> {
  return http.post<JobData>('/index/sync', { repoPath });
}

export async function fullReindex(repoPath?: string): Promise<ApiResponse<JobData>> {
  return http.post<JobData>('/index/full', { repoPath });
}

export async function cleanIndex(repoPath?: string): Promise<ApiResponse<CleanData>> {
  return http.delete<CleanData>('/index/clean', { repoPath });
}

export async function getIndexStatus(_repoPath?: string): Promise<ApiResponse<IndexStatusData>> {
  return http.get<IndexStatusData>('/index/status');
}
