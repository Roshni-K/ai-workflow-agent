'use client';

import { GitBranch, AlertCircle, CheckCircle, Loader2 } from 'lucide-react';
import * as texts from '@/lib/constants/texts';
import type { RepoListProps } from './types';

export function RepoList({
  repos,
  selectedRepo,
  isCloning,
  onSelectRepo,
  onSync,
}: RepoListProps) {
  const getStatusBadge = (status?: string) => {
    switch (status) {
      case 'ready':
        return (
          <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-green-500/20 text-green-600 dark:text-green-400">
            <CheckCircle className="h-3 w-3" />
            Ready
          </span>
        );
      case 'indexing':
        return (
          <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-600 dark:text-blue-400">
            <Loader2 className="h-3 w-3 animate-spin" />
            Indexing
          </span>
        );
      case 'failed':
        return (
          <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-red-500/20 text-red-600 dark:text-red-400">
            <AlertCircle className="h-3 w-3" />
            Index Required
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-muted-foreground">
        {texts.REPO_CLONED_LABEL}
      </p>
      <div className="space-y-1">
        {repos.map((repo) => (
          <div
            key={repo.name}
            onClick={() => onSelectRepo(repo.path)}
            className={`w-full text-left p-3 rounded-md transition-colors cursor-pointer ${
              selectedRepo === repo.path
                ? 'bg-primary/10 border border-primary/30'
                : 'hover:bg-muted'
            } ${isCloning || !repo.path ? 'opacity-50 cursor-not-allowed' : ''}`}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (!isCloning && repo.path) {
                  onSelectRepo(repo.path);
                }
              }
            }}
          >
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-muted-foreground flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="font-mono text-sm truncate">{repo.name}</div>
                {repo.branch && (
                  <div className="text-xs text-muted-foreground">
                    {texts.REPO_BRANCH_PREFIX}{repo.branch}
                  </div>
                )}
                {!repo.path && (
                  <div className="text-xs text-amber-600 dark:text-amber-400">
                    Not cloned locally - will auto-clone on first use
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                {getStatusBadge(repo.status)}
                {repo.status === 'failed' && onSync && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onSync(repo.path);
                    }}
                    className="text-xs px-2 py-1 rounded bg-blue-500 text-white hover:bg-blue-600 transition-colors"
                  >
                    Index
                  </button>
                )}
                {selectedRepo === repo.path && (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-primary/20 text-primary">
                    {texts.REPO_ACTIVE_BADGE}
                  </span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
