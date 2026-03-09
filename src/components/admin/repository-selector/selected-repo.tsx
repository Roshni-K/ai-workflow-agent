'use client';

import * as texts from '@/lib/constants/texts';
import type { SelectedRepoProps } from './types';

export function SelectedRepo({ repoPath }: SelectedRepoProps) {
  return (
    <div className="p-3 rounded-md bg-muted">
      <p className="text-xs text-muted-foreground mb-1">{texts.REPO_SELECTED_LABEL}</p>
      <p className="font-mono text-sm break-all">{repoPath.split('/').pop()}</p>
    </div>
  );
}
