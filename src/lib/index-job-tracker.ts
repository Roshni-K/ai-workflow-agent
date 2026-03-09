/**
 * Index Job Tracker
 *
 * Modular job tracking for code indexing operations using module-level state.
 *
 * Architecture:
 * - Module-level Map (naturally persists in Node.js process)
 * - Attached to globalThis to survive Next.js HMR in development
 * - Pure functions instead of class pattern
 *
 * Why globalThis:
 * - Development: Next.js HMR re-executes modules → module variables reset
 * - Production: Modules load once → module variables persist naturally
 * - globalThis survives HMR, ensuring jobs aren't lost during dev hot-reload
 *
 * Note: For production multi-instance deployments, replace with Redis or database.
 */

import type { IndexingStats } from '@/agents/services/code-index/orchestrator';
import { logger } from '@/agents/utils/logger';

export interface ProgressEvent {
  timestamp: Date;
  type: 'file_start' | 'file_complete' | 'embedding_stored' | 'info';
  message: string;
  data?: Record<string, unknown>;
}

export interface IndexJobStatus {
  jobId: string;
  repoPath: string;
  repoName?: string; // Extracted repo name
  repoUrl?: string; // GitHub URL (for UI display and restoration)
  repoBranch?: string; // Branch name (for UI display and restoration)
  status: 'running' | 'completed' | 'failed';
  result?: IndexingStats;
  error?: string;
  startedAt: Date;
  completedAt?: Date;
  progressEvents?: ProgressEvent[];
}

declare global {
  // eslint-disable-next-line no-var
  var jobTrackerState:
    | {
        jobs: Map<string, IndexJobStatus>;
        currentJobId: string | null;
      }
    | undefined;
}
function getState() {
  if (!globalThis.jobTrackerState) {
    globalThis.jobTrackerState = {
      jobs: new Map<string, IndexJobStatus>(),
      currentJobId: null,
    };
    logger.info('Initialized job tracker state');
  }
  return globalThis.jobTrackerState;
}

export function createJob(
  jobId: string,
  repoPath: string,
  metadata?: { repoName?: string; repoUrl?: string; repoBranch?: string }
): void {
  const state = getState();
  state.jobs.set(jobId, {
    jobId,
    repoPath,
    repoName: metadata?.repoName,
    repoUrl: metadata?.repoUrl,
    repoBranch: metadata?.repoBranch,
    status: 'running',
    startedAt: new Date(),
    progressEvents: [],
  });
  state.currentJobId = jobId;
  logger.info('Created job', { jobId, repoName: metadata?.repoName });
}

export function addProgressEvent(jobId: string, event: Omit<ProgressEvent, 'timestamp'>): void {
  const state = getState();
  const job = state.jobs.get(jobId);
  if (job && job.progressEvents) {
    job.progressEvents.push({
      ...event,
      timestamp: new Date(),
    });
    if (job.progressEvents.length > 100) {
      job.progressEvents.shift();
    }
  }
}

export function getJob(jobId: string): IndexJobStatus | undefined {
  const state = getState();
  return state.jobs.get(jobId);
}

export function getCurrentJobId(): string | null {
  const state = getState();
  return state.currentJobId;
}

export function isJobRunning(): boolean {
  const state = getState();
  if (!state.currentJobId) return false;
  const job = state.jobs.get(state.currentJobId);
  return job?.status === 'running';
}

export function completeJob(jobId: string, result: IndexingStats): void {
  const state = getState();
  const job = state.jobs.get(jobId);
  if (job) {
    job.status = 'completed';
    job.result = result;
    job.completedAt = new Date();
    logger.info('Job completed', { jobId });
  }
  if (state.currentJobId === jobId) {
    state.currentJobId = null;
  }
}

export function failJob(jobId: string, error: string): void {
  const state = getState();
  const job = state.jobs.get(jobId);
  if (job) {
    job.status = 'failed';
    job.error = error;
    job.completedAt = new Date();
    logger.error('Job failed', { jobId, error });
  }
  if (state.currentJobId === jobId) {
    state.currentJobId = null;
  }
}

export function getAllJobs(): IndexJobStatus[] {
  const state = getState();
  return Array.from(state.jobs.values());
}

export function getCompletedJobsForRepo(repoPath: string): IndexJobStatus[] {
  const state = getState();
  return Array.from(state.jobs.values())
    .filter((job) => job.repoPath === repoPath && job.status === 'completed')
    .sort((a, b) => {
      if (!a.completedAt || !b.completedAt) return 0;
      return b.completedAt.getTime() - a.completedAt.getTime();
    });
}

export function getJobTracker() {
  return {
    createJob,
    addProgressEvent,
    getJob,
    getCurrentJobId,
    isJobRunning,
    completeJob,
    failJob,
    getAllJobs,
    getCompletedJobsForRepo,
  };
}
