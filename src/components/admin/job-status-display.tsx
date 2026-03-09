'use client';

import { useEffect, useState, useRef } from 'react';
import { Loader2, CheckCircle2, XCircle, Clock, FileText, Check } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useAdmin } from '@/app/admin/admin-context';
import type { IndexingStats } from '@/agents/services/code-index/orchestrator';
import type { ProgressEvent } from '@/lib/index-job-tracker';
import * as texts from '@/lib/constants/texts';

interface JobStatus {
  jobId: string;
  status: 'running' | 'completed' | 'failed';
  result?: IndexingStats;
  error?: string;
  startedAt: Date;
  completedAt?: Date;
  durationMs: number;
  progressEvents?: ProgressEvent[];
}

export function JobStatusDisplay() {
  const { currentJobId, setCurrentJobId } = useAdmin();
  const [jobStatus, setJobStatus] = useState<JobStatus | null>(null);
  const progressEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom of progress events
  useEffect(() => {
    if (jobStatus?.progressEvents && jobStatus.status === 'running') {
      progressEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [jobStatus?.progressEvents, jobStatus?.status]);

  useEffect(() => {
    if (!currentJobId) {
      setJobStatus(null);
      return;
    }

    // Connect to SSE stream for real-time updates
    const eventSource = new EventSource(
      `/api/v0/index/stream/${currentJobId}`
    );

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as JobStatus;
        setJobStatus({
          ...data,
          startedAt: new Date(data.startedAt),
          completedAt: data.completedAt ? new Date(data.completedAt) : undefined,
        });
      } catch (error) {
        console.error('Failed to parse job status', error);
      }
    };

    eventSource.onerror = () => {
      eventSource.close();
    };

    return () => {
      eventSource.close();
    };
  }, [currentJobId]);

  if (!currentJobId || !jobStatus) {
    return null;
  }

  const formatDuration = (ms: number) => {
    if (!ms || isNaN(ms)) return '0s';
    const seconds = Math.floor(ms / 1000);
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}m ${remainingSeconds}s`;
  };

  const getStatusIcon = () => {
    switch (jobStatus.status) {
      case 'running':
        return <Loader2 className="h-5 w-5 animate-spin text-blue-500" />;
      case 'completed':
        return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      case 'failed':
        return <XCircle className="h-5 w-5 text-red-500" />;
    }
  };

  const getStatusColor = () => {
    switch (jobStatus.status) {
      case 'running':
        return 'border-blue-500/50 bg-blue-50 dark:bg-blue-950/20';
      case 'completed':
        return 'border-green-500/50 bg-green-50 dark:bg-green-950/20';
      case 'failed':
        return 'border-red-500/50 bg-red-50 dark:bg-red-950/20';
    }
  };

  return (
    <Card className={`p-6 border-2 ${getStatusColor()}`}>
      <div className="space-y-4">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            {getStatusIcon()}
            <div>
              <h3 className="font-semibold">
                {jobStatus.status === 'running' && texts.JOB_STATUS_RUNNING}
                {jobStatus.status === 'completed' && texts.JOB_STATUS_COMPLETED}
                {jobStatus.status === 'failed' && texts.JOB_STATUS_FAILED}
              </h3>
              <p className="text-sm text-muted-foreground">
                {texts.JOB_ID_LABEL}{jobStatus.jobId}
              </p>
            </div>
          </div>

          {jobStatus.status !== 'running' && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCurrentJobId(null)}
            >
              {texts.JOB_DISMISS_BUTTON}
            </Button>
          )}
        </div>

        {/* Duration */}
        <div className="flex items-center gap-2 text-sm">
          <Clock className="h-4 w-4 text-muted-foreground" />
          <span>{texts.JOB_DURATION_LABEL}{formatDuration(jobStatus.durationMs)}</span>
        </div>

        {/* Progress bar for running jobs */}
        {jobStatus.status === 'running' && (
          <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
            <div className="h-full bg-blue-500 animate-pulse rounded-full w-1/2" />
          </div>
        )}

        {/* Progress events for running jobs */}
        {jobStatus.status === 'running' && jobStatus.progressEvents && jobStatus.progressEvents.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-muted-foreground">{texts.JOB_PROGRESS_LABEL}</h4>
            <div className="max-h-48 overflow-y-auto bg-muted/30 rounded-md p-3 space-y-1">
              {jobStatus.progressEvents.map((event, index) => (
                <div key={index} className="flex items-start gap-2 text-sm">
                  {event.type === 'file_start' && <FileText className="h-4 w-4 text-blue-500 flex-shrink-0 mt-0.5" />}
                  {event.type === 'file_complete' && <Check className="h-4 w-4 text-green-500 flex-shrink-0 mt-0.5" />}
                  {event.type === 'embedding_stored' && <Check className="h-4 w-4 text-green-400 flex-shrink-0 mt-0.5" />}
                  {event.type === 'info' && <FileText className="h-4 w-4 text-gray-500 flex-shrink-0 mt-0.5" />}
                  <span className="text-muted-foreground flex-1 break-all">{event.message}</span>
                </div>
              ))}
              <div ref={progressEndRef} />
            </div>
          </div>
        )}

        {/* Results for completed jobs */}
        {jobStatus.status === 'completed' && jobStatus.result && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <p className="text-muted-foreground">{texts.JOB_FILES_LABEL}</p>
              <p className="text-lg font-semibold">
                {jobStatus.result.filesIndexed}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">{texts.JOB_CHUNKS_LABEL}</p>
              <p className="text-lg font-semibold">
                {jobStatus.result.chunksCreated}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">{texts.JOB_ADDED_LABEL}</p>
              <p className="text-lg font-semibold text-green-600 dark:text-green-400">
                {jobStatus.result.added}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">{texts.JOB_DELETED_LABEL}</p>
              <p className="text-lg font-semibold text-red-600 dark:text-red-400">
                {jobStatus.result.deleted}
              </p>
            </div>
          </div>
        )}

        {/* Error message for failed jobs */}
        {jobStatus.status === 'failed' && jobStatus.error && (
          <div className="p-3 rounded-md bg-red-100 dark:bg-red-900/20 text-red-900 dark:text-red-200 text-sm">
            {jobStatus.error}
          </div>
        )}
      </div>
    </Card>
  );
}
