/**
 * Types for Repository Selector components
 */

export interface RepoInfo {
  name: string;
  path: string;
  url?: string;
  branch?: string;
  status?: 'ready' | 'indexing' | 'failed';
  jobId?: string;
  lastIndexed?: string;
}

export interface CloneFormProps {
  githubUrl: string;
  setGithubUrl: (url: string) => void;
  githubBranch: string;
  setGithubBranch: (branch: string) => void;
  isCloning: boolean;
  onClone: () => void;
  onCancel: () => void;
}

export interface RepoListProps {
  repos: RepoInfo[];
  selectedRepo: string | null;
  isCloning: boolean;
  onSelectRepo: (path: string) => void;
  onSync?: (repoPath: string) => void;
}

export interface EmptyStateProps {
  activeRepoUrl: string | null;
}

export interface SelectedRepoProps {
  repoPath: string;
}
