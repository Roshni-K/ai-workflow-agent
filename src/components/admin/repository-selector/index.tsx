'use client';

import { useState, useEffect } from 'react';
import { GitBranch } from 'lucide-react';
import { toast } from 'sonner';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useAdmin } from '@/app/admin/admin-context';
import { listRepos, cloneRepo, syncIndex } from '@/lib/services/apis';
import * as texts from '@/lib/constants/texts';
import { CloneForm } from './clone-form';
import { RepoList } from './repo-list';
import { EmptyState } from './empty-state';
import { SelectedRepo } from './selected-repo';
import type { RepoInfo } from './types';

export function RepositorySelector() {
  const { selectedRepo, setSelectedRepo, setCurrentJobId } = useAdmin();

  // Repository add state
  const [githubUrl, setGithubUrl] = useState('');
  const [githubBranch, setGithubBranch] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [clonedRepos, setClonedRepos] = useState<RepoInfo[]>([]);
  const [activeRepoUrl, setActiveRepoUrl] = useState<string | null>(null);

  // Load cloned repos on mount and auto-select first one
  useEffect(() => {
    loadClonedRepos();
  }, []);

  const loadClonedRepos = async () => {
    try {
      const response = await listRepos();
      if (response.success && response.data) {
        const repos = response.data.repos || [];
        setClonedRepos(repos);
        setActiveRepoUrl(response.data.activeRepoUrl || null);

        // Auto-select first repo if none selected
        if (repos.length > 0 && !selectedRepo) {
          setSelectedRepo(repos[0].path);
        }
      }
    } catch (error) {
      console.error('Failed to load cloned repos', error);
    }
  };

  const handleSelectRepo = (repoPath: string) => {
    setSelectedRepo(repoPath);
    setShowAddForm(false);
    toast.success(texts.REPO_SELECT_SUCCESS, {
      description: repoPath.split('/').pop(),
    });
  };

  const handleAddRepo = async () => {
    if (!githubUrl.trim()) {
      toast.error(texts.REPO_ADD_ERROR_URL);
      return;
    }

    setIsAdding(true);
    const loadingToast = toast.loading(texts.REPO_ADD_STARTING);

    try {
      const response = await cloneRepo(githubUrl.trim(), githubBranch.trim() || undefined);

      if (!response.success) {
        toast.error(texts.REPO_ADD_FAILED, {
          id: loadingToast,
          description: response.error,
        });
      } else if (response.data) {
        // Show success with job ID for tracking
        toast.success(texts.REPO_ADD_SUCCESS, {
          id: loadingToast,
          description: `${response.data.repoName} - Job ID: ${response.data.jobId}`,
        });

        // Select the added repo
        setSelectedRepo(response.data.repoPath);

        // Set the current job ID in admin context
        setCurrentJobId(response.data.jobId);

        // Clear inputs and hide form
        setGithubUrl('');
        setGithubBranch('');
        setShowAddForm(false);

        // Reload repos list
        await loadClonedRepos();
      }
    } catch (error) {
      console.error('Add repository error:', error);
      toast.error(texts.REPO_ADD_FAILED, {
        id: loadingToast,
        description: texts.INDEX_ERROR_UNEXPECTED,
      });
    } finally {
      setIsAdding(false);
    }
  };

  const handleCancelAdd = () => {
    setShowAddForm(false);
    setGithubUrl('');
    setGithubBranch('');
  };

  const handleSync = async (repoPath: string) => {
    const loadingToast = toast.loading(texts.INDEX_SYNC_STARTING);

    try {
      const response = await syncIndex(repoPath);

      if (!response.success) {
        toast.error(texts.INDEX_SYNC_FAILED, {
          id: loadingToast,
          description: response.error,
        });
      } else if (response.data) {
        toast.success(texts.INDEX_SYNC_SUCCESS, {
          id: loadingToast,
          description: `${texts.INDEX_SYNC_SUCCESS_ID}${response.data.jobId}`,
        });
        setCurrentJobId(response.data.jobId);
        await loadClonedRepos();
      }
    } catch (error) {
      console.error('Sync error:', error);
      toast.error(texts.INDEX_SYNC_FAILED, {
        id: loadingToast,
        description: texts.INDEX_ERROR_UNEXPECTED,
      });
    }
  };

  return (
    <Card className="p-6">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <GitBranch className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-lg font-semibold">{texts.REPO_SECTION_HEADING}</h2>
          </div>
          {/* Add Repository button for multi-repo support */}
          {!showAddForm && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowAddForm(true)}
            >
              {texts.REPO_ADD_BUTTON}
            </Button>
          )}
        </div>

        {/* Add Repository Form - combines clone + index */}
        {showAddForm && (
          <CloneForm
            githubUrl={githubUrl}
            setGithubUrl={setGithubUrl}
            githubBranch={githubBranch}
            setGithubBranch={setGithubBranch}
            isCloning={isAdding}
            onClone={handleAddRepo}
            onCancel={handleCancelAdd}
          />
        )}

        {/* Selected Repository Display */}
        {selectedRepo && <SelectedRepo repoPath={selectedRepo} />}

        {/* Repository List */}
        {clonedRepos.length > 0 ? (
          <RepoList
            repos={clonedRepos}
            selectedRepo={selectedRepo}
            isCloning={isAdding}
            onSelectRepo={handleSelectRepo}
            onSync={handleSync}
          />
        ) : !showAddForm ? (
          <EmptyState activeRepoUrl={activeRepoUrl} />
        ) : null}
      </div>
    </Card>
  );
}
