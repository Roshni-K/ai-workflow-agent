/**
 * GitHub Tool Types
 */

export type GitHubConfig = {
  token: string;
  owner: string;
  repo: string;
  baseBranch?: string;
};

export type PatchFile = {
  path: string;
  content: string | null; // null for deletions
  action: 'create' | 'update' | 'delete';
};

export type Patch = {
  files: PatchFile[];
  explanation: string;
};

export type PRMetadata = {
  title: string;
  description: string;
  branch: string;
  labels?: string[];
  reviewers?: string[];
  assignees?: string[];
  draft?: boolean;
};

export type PRResult = {
  number: number;
  url: string;
  htmlUrl: string;
  branch: string;
};
