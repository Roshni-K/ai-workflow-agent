/**
 * GET /api/v0/index/jobs
 *
 * Get all indexing jobs (for job history display)
 *
 * Example:
 * curl http://localhost:3000/api/v0/index/jobs
 */

import { NextResponse } from 'next/server';
import { getJobTracker } from '@/lib/index-job-tracker';

export async function GET() {
  try {
    const tracker = getJobTracker();
    const allJobs = tracker.getAllJobs();

    // Sort by start time, most recent first
    const sortedJobs = allJobs.sort((a, b) => {
      return b.startedAt.getTime() - a.startedAt.getTime();
    });

    return NextResponse.json({
      jobs: sortedJobs,
      total: sortedJobs.length,
    });
  } catch (error) {
    console.error('Error fetching job history', error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
