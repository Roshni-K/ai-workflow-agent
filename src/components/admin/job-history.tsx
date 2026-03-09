'use client';

import { useState, useEffect } from 'react';
import { History, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { getJobs } from '@/lib/services/apis';
import type { IndexJobStatus } from '@/lib/index-job-tracker';
import * as texts from '@/lib/constants/texts';

export function JobHistory() {
  const [jobs, setJobs] = useState<IndexJobStatus[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const loadJobs = async () => {
    setIsLoading(true);
    try {
      const response = await getJobs();
      if (response.success && response.data) {
        // Convert date strings to Date objects
        const jobs = (response.data.jobs || []).map((job: IndexJobStatus) => ({
          ...job,
          startedAt: new Date(job.startedAt),
          completedAt: job.completedAt ? new Date(job.completedAt) : undefined,
        }));
        setJobs(jobs);
      }
    } catch (error) {
      console.error('Failed to load job history', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadJobs();
  }, []);

  const formatDate = (date: Date) => {
    return new Date(date).toLocaleString();
  };

  const formatDuration = (ms: number) => {
    const seconds = Math.floor(ms / 1000);
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}m ${remainingSeconds}s`;
  };

  const getStatusBadge = (status: string) => {
    const colors = {
      running: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
      completed: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
      failed: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
    };

    return (
      <span
        className={`px-2 py-1 rounded-full text-xs font-medium ${colors[status as keyof typeof colors] || ''}`}
      >
        {status}
      </span>
    );
  };

  return (
    <Card className="p-6">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-lg font-semibold">{texts.HISTORY_SECTION_HEADING}</h2>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={loadJobs}
            disabled={isLoading}
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </Button>
        </div>

        {jobs.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <p>{texts.HISTORY_EMPTY_MESSAGE}</p>
            <p className="text-xs mt-1">
              {texts.HISTORY_EMPTY_HINT}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {jobs.map((job) => (
              <div
                key={job.jobId}
                className="p-3 rounded-md border bg-card hover:bg-muted/50 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm">{job.jobId}</span>
                      {getStatusBadge(job.status)}
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {texts.HISTORY_STARTED_LABEL}{formatDate(job.startedAt)}
                      {job.completedAt && (
                        <span className="ml-3">
                          {texts.HISTORY_DURATION_LABEL}{formatDuration(
                            job.completedAt.getTime() - job.startedAt.getTime()
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                  {job.result && (
                    <div className="text-xs text-right">
                      <div>{texts.HISTORY_FILES_LABEL}{job.result.filesIndexed}</div>
                      <div>{texts.HISTORY_CHUNKS_LABEL}{job.result.chunksCreated}</div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
