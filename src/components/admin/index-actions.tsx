'use client';

import { useState } from 'react';
import { RefreshCw, Database, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useAdmin } from '@/app/admin/admin-context';
import { syncIndex, fullReindex, cleanIndex } from '@/lib/services/apis';
import * as texts from '@/lib/constants/texts';

export function IndexActions() {
  const { selectedRepo, setCurrentJobId } = useAdmin();
  const [isLoading, setIsLoading] = useState(false);

  const handleSync = async () => {
    if (!selectedRepo) {
      toast.error(texts.INDEX_ERROR_NO_REPO);
      return;
    }

    setIsLoading(true);
    const loadingToast = toast.loading(texts.INDEX_SYNC_STARTING);

    try {
      const response = await syncIndex(selectedRepo);

      if (!response.success) {
        toast.error(texts.INDEX_SYNC_FAILED, {
          id: loadingToast,
          description: response.error,
        });
      } else if (response.data) {
        setCurrentJobId(response.data.jobId);
        toast.success(texts.INDEX_SYNC_SUCCESS, {
          id: loadingToast,
          description: `${texts.INDEX_SYNC_SUCCESS_ID}${response.data.jobId}`,
        });
      }
    } catch (error) {
      console.error('Sync error:', error);
      toast.error(texts.INDEX_SYNC_ERROR, {
        id: loadingToast,
        description: texts.INDEX_ERROR_UNEXPECTED,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleFullReindex = async () => {
    if (!selectedRepo) {
      toast.error(texts.INDEX_ERROR_NO_REPO);
      return;
    }

    const confirmed = window.confirm(texts.INDEX_REINDEX_CONFIRM);

    if (!confirmed) return;

    setIsLoading(true);
    const loadingToast = toast.loading(texts.INDEX_REINDEX_STARTING);

    try {
      const response = await fullReindex(selectedRepo);

      if (!response.success) {
        toast.error(texts.INDEX_REINDEX_FAILED, {
          id: loadingToast,
          description: response.error,
        });
      } else if (response.data) {
        setCurrentJobId(response.data.jobId);
        toast.success(texts.INDEX_REINDEX_SUCCESS, {
          id: loadingToast,
          description: `${texts.INDEX_SYNC_SUCCESS_ID}${response.data.jobId}`,
        });
      }
    } catch (error) {
      console.error('Full reindex error:', error);
      toast.error(texts.INDEX_REINDEX_ERROR, {
        id: loadingToast,
        description: texts.INDEX_ERROR_UNEXPECTED,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleClean = async () => {
    if (!selectedRepo) {
      toast.error(texts.INDEX_ERROR_NO_REPO);
      return;
    }

    const confirmed = window.confirm(texts.INDEX_CLEAN_CONFIRM);

    if (!confirmed) return;

    setIsLoading(true);
    const loadingToast = toast.loading(texts.INDEX_CLEAN_STARTING);

    try {
      const response = await cleanIndex(selectedRepo);

      if (!response.success) {
        toast.error(texts.INDEX_CLEAN_FAILED, {
          id: loadingToast,
          description: response.error,
        });
      } else if (response.data) {
        toast.success(texts.INDEX_CLEAN_SUCCESS, {
          id: loadingToast,
          description: `${texts.INDEX_CLEAN_SUCCESS_COUNT}${response.data.deletedChunks}${texts.INDEX_CLEAN_SUCCESS_CHUNKS}`,
        });
      }
    } catch (error) {
      console.error('Clean error:', error);
      toast.error(texts.INDEX_CLEAN_FAILED, {
        id: loadingToast,
        description: texts.INDEX_ERROR_UNEXPECTED,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const disabled = !selectedRepo || isLoading;

  return (
    <Card className="p-6">
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">{texts.INDEX_SECTION_HEADING}</h2>
          <p className="text-xs text-muted-foreground mt-1">
            New repositories are automatically indexed when added
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Sync Button */}
          <Button
            onClick={handleSync}
            disabled={disabled}
            className="h-auto py-4 flex-col gap-2"
          >
            <RefreshCw className={`h-5 w-5 ${isLoading ? 'animate-spin' : ''}`} />
            <div>
              <div className="font-semibold">{texts.INDEX_SYNC_BUTTON}</div>
              <div className="text-xs opacity-80 font-normal">
                {texts.INDEX_SYNC_DESCRIPTION}
              </div>
            </div>
          </Button>

          {/* Full Reindex Button */}
          <Button
            onClick={handleFullReindex}
            disabled={disabled}
            variant="outline"
            className="h-auto py-4 flex-col gap-2"
          >
            <Database className={`h-5 w-5 ${isLoading ? 'animate-spin' : ''}`} />
            <div>
              <div className="font-semibold">{texts.INDEX_REINDEX_BUTTON}</div>
              <div className="text-xs opacity-80 font-normal">
                {texts.INDEX_REINDEX_DESCRIPTION}
              </div>
            </div>
          </Button>

          {/* Clean Button */}
          <Button
            onClick={handleClean}
            disabled={disabled}
            variant="destructive"
            className="h-auto py-4 flex-col gap-2"
          >
            <Trash2 className="h-5 w-5" />
            <div>
              <div className="font-semibold">{texts.INDEX_CLEAN_BUTTON}</div>
              <div className="text-xs opacity-80 font-normal">
                {texts.INDEX_CLEAN_DESCRIPTION}
              </div>
            </div>
          </Button>
        </div>

        {!selectedRepo && (
          <p className="text-sm text-muted-foreground text-center">
            {texts.INDEX_INFO_SELECT_REPO}
          </p>
        )}
      </div>
    </Card>
  );
}
