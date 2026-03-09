'use client';

import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import * as texts from '@/lib/constants/texts';
import type { CloneFormProps } from './types';

export function CloneForm({
  githubUrl,
  setGithubUrl,
  githubBranch,
  setGithubBranch,
  isCloning,
  onClone,
  onCancel,
}: CloneFormProps) {
  return (
    <div className="space-y-3 p-4 border rounded-lg bg-muted/30">
      <div className="space-y-2">
        <label className="text-sm font-medium">
          {texts.REPO_ADD_URL_LABEL}
        </label>
        <Input
          value={githubUrl}
          onChange={(e) => setGithubUrl(e.target.value)}
          placeholder={texts.REPO_ADD_URL_PLACEHOLDER}
          className="font-mono"
          disabled={isCloning}
          autoFocus
        />
      </div>

      <div className="space-y-2">
        <label className="text-sm font-medium">
          {texts.REPO_ADD_BRANCH_LABEL}
        </label>
        <Input
          value={githubBranch}
          onChange={(e) => setGithubBranch(e.target.value)}
          placeholder={texts.REPO_ADD_BRANCH_PLACEHOLDER}
          disabled={isCloning}
        />
      </div>

      <div className="flex gap-2">
        <Button
          onClick={onClone}
          size="sm"
          disabled={isCloning || !githubUrl.trim()}
        >
          {isCloning && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
          {texts.REPO_ADD_BUTTON}
        </Button>
        <Button
          onClick={onCancel}
          variant="outline"
          size="sm"
          disabled={isCloning}
        >
          {texts.REPO_CANCEL_BUTTON}
        </Button>
      </div>
    </div>
  );
}
