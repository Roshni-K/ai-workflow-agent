'use client';

import { GitBranch } from 'lucide-react';
import * as texts from '@/lib/constants/texts';
import type { EmptyStateProps } from './types';

export function EmptyState({ activeRepoUrl }: EmptyStateProps) {
  return (
    <div className="text-center py-8 text-muted-foreground">
      <GitBranch className="h-12 w-12 mx-auto mb-3 opacity-50" />
      {activeRepoUrl ? (
        <>
          <p className="text-sm">{texts.REPO_LOADING}</p>
          <p className="text-xs mt-1 font-mono">{activeRepoUrl}</p>
        </>
      ) : (
        <>
          <p className="text-sm">{texts.REPO_EMPTY_TITLE}</p>
          <p className="text-xs mt-1">{texts.REPO_EMPTY_HINT}</p>
        </>
      )}
    </div>
  );
}
