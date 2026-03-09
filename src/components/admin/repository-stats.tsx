'use client';

import { useState, useEffect } from 'react';
import { BarChart3, RefreshCw, FileCode, Package } from 'lucide-react';
import { toast } from 'sonner';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useAdmin } from '@/app/admin/admin-context';
import { getIndexStatus } from '@/lib/services/apis';
import type { IndexingStats } from '@/agents/services/code-index/orchestrator';
import * as texts from '@/lib/constants/texts';

interface RepositoryStatus {
  repository: string;
  currentJob: {
    jobId: string;
    startedAt: Date;
    durationMs: number;
  } | null;
  stats: IndexingStats;
}

export function RepositoryStats() {
  const { selectedRepo } = useAdmin();
  const [stats, setStats] = useState<RepositoryStatus | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStats = async () => {
    if (!selectedRepo) {
      setStats(null);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await getIndexStatus(selectedRepo);

      if (!response.success) {
        setError(response.error || texts.STATS_ERROR_LOAD);
        toast.error(texts.STATS_ERROR_LOAD, {
          description: response.error,
        });
      } else if (response.data) {
        setStats(response.data as unknown as RepositoryStatus);
      }
    } catch (err) {
      console.error('Failed to load repository stats', err);
      const errorMessage = texts.STATS_ERROR_LOAD;
      setError(errorMessage);
      toast.error(errorMessage, {
        description: texts.STATS_ERROR_UNEXPECTED,
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadStats();
  }, [selectedRepo]);

  if (!selectedRepo) {
    return null;
  }

  if (error) {
    return (
      <Card className="p-6">
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-lg font-semibold">{texts.STATS_SECTION_HEADING}</h2>
          </div>
          <div className="text-center py-4 text-red-500">
            {error}
          </div>
          <Button onClick={loadStats} variant="outline" size="sm" className="w-full">
            <RefreshCw className="h-4 w-4 mr-2" />
            {texts.STATS_RETRY_BUTTON}
          </Button>
        </div>
      </Card>
    );
  }

  if (isLoading && !stats) {
    return (
      <Card className="p-6">
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-lg font-semibold">{texts.STATS_SECTION_HEADING}</h2>
          </div>
          <div className="text-center py-8">
            <Loader2 className="h-8 w-8 animate-spin mx-auto text-muted-foreground" />
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-6">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-lg font-semibold">{texts.STATS_SECTION_HEADING}</h2>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={loadStats}
            disabled={isLoading}
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </Button>
        </div>

        {stats ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-4 rounded-md bg-muted/50">
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <FileCode className="h-4 w-4" />
                <span className="text-sm">{texts.STATS_FILES_LABEL}</span>
              </div>
              <p className="text-2xl font-bold">{stats.stats.filesIndexed || 0}</p>
            </div>

            <div className="p-4 rounded-md bg-muted/50">
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <Package className="h-4 w-4" />
                <span className="text-sm">{texts.STATS_CHUNKS_LABEL}</span>
              </div>
              <p className="text-2xl font-bold">{stats.stats.chunksCreated || 0}</p>
            </div>

            <div className="p-4 rounded-md bg-muted/50">
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <span className="text-sm">{texts.STATS_ADDED_LABEL}</span>
              </div>
              <p className="text-2xl font-bold text-green-600 dark:text-green-400">
                {stats.stats.added || 0}
              </p>
            </div>

            <div className="p-4 rounded-md bg-muted/50">
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <span className="text-sm">{texts.STATS_DELETED_LABEL}</span>
              </div>
              <p className="text-2xl font-bold text-red-600 dark:text-red-400">
                {stats.stats.deleted || 0}
              </p>
            </div>
          </div>
        ) : (
          <div className="text-center py-8 text-muted-foreground">
            <p>{texts.STATS_EMPTY_MESSAGE}</p>
            <p className="text-xs mt-1">{texts.STATS_EMPTY_HINT}</p>
          </div>
        )}

        {stats?.currentJob && (
          <div className="p-3 rounded-md bg-blue-50 dark:bg-blue-950/20 text-sm">
            <p className="font-medium">{texts.STATS_ACTIVE_JOB}{stats.currentJob.jobId}</p>
            <p className="text-xs text-muted-foreground">
              {texts.STATS_DURATION}{Math.floor(stats.currentJob.durationMs / 1000)}s
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

function Loader2({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}
