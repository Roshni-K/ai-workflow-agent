import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/repo-registry', () => ({
  resolveRepoAlias: vi.fn(),
}));

vi.mock('@/lib/repo-manager', () => ({
  urlToRepoName: vi.fn(),
}));

vi.mock('../../index', () => ({
  getRepository: vi.fn(),
}));

vi.mock('../../tag-extractor', () => ({
  extractTags: vi.fn(() => ['test-tag']),
}));

vi.mock('@langchain/google-vertexai', () => ({
  VertexAIEmbeddings: vi.fn().mockImplementation(() => ({
    embedQuery: vi.fn().mockResolvedValue([0.1, 0.2, 0.3]),
  })),
}));

import { handleMemoryCommand } from '../handle-memory-command';
import { resolveRepoAlias } from '@/lib/repo-registry';
import { urlToRepoName } from '@/lib/repo-manager';
import { getRepository } from '../../index';
import type { MemoryCommand } from '../memory-command-parser';

const mockRepo = {
  createArtifact: vi.fn().mockResolvedValue({ id: 'mem_guardrail_test123' }),
  updateArtifact: vi.fn().mockResolvedValue(undefined),
  logEvent: vi.fn().mockResolvedValue(undefined),
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getRepository).mockResolvedValue(mockRepo as never);
});

describe('handleMemoryCommand', () => {
  it('resolves short repo alias to canonical name before storing', async () => {
    vi.mocked(resolveRepoAlias).mockResolvedValue('my-org-my-repo');

    const cmd: MemoryCommand = {
      type: 'guardrail',
      scope: 'repo',
      repoId: 'aura', // user typed "for aura"
      statement: 'Always use vi.mock()',
      raw: 'save as guardrail for aura: Always use vi.mock()',
    };

    await handleMemoryCommand(cmd, { orgId: 'default' });

    expect(resolveRepoAlias).toHaveBeenCalledWith('aura');
    expect(mockRepo.createArtifact).toHaveBeenCalledWith(
      expect.objectContaining({ repoId: 'my-org-my-repo' }),
    );
  });

  it('keeps canonical name unchanged when already canonical', async () => {
    vi.mocked(resolveRepoAlias).mockResolvedValue('my-org-my-repo');

    const cmd: MemoryCommand = {
      type: 'fact',
      scope: 'repo',
      repoId: 'my-org-my-repo',
      statement: 'Uses ESM modules',
      raw: 'save as fact for my-org-my-repo: Uses ESM modules',
    };

    await handleMemoryCommand(cmd, { orgId: 'default' });

    expect(resolveRepoAlias).toHaveBeenCalledWith('my-org-my-repo');
    expect(mockRepo.createArtifact).toHaveBeenCalledWith(
      expect.objectContaining({ repoId: 'my-org-my-repo' }),
    );
  });

  it('falls back to selectedRepo when no repoId in command', async () => {
    vi.mocked(urlToRepoName).mockReturnValue('my-org-my-repo');
    vi.mocked(resolveRepoAlias).mockResolvedValue('my-org-my-repo');

    const cmd: MemoryCommand = {
      type: 'guardrail',
      scope: 'repo',
      repoId: undefined,
      statement: 'No eval',
      raw: 'save as guardrail: No eval',
    };

    await handleMemoryCommand(cmd, {
      orgId: 'default',
      selectedRepo: 'my-org-my-repo',
    });

    expect(urlToRepoName).toHaveBeenCalledWith('my-org-my-repo');
    expect(resolveRepoAlias).toHaveBeenCalledWith('my-org-my-repo');
    expect(mockRepo.createArtifact).toHaveBeenCalledWith(
      expect.objectContaining({ repoId: 'my-org-my-repo' }),
    );
  });

  it('stores as-is when alias does not match any registry entry', async () => {
    vi.mocked(resolveRepoAlias).mockResolvedValue('unknown-repo');

    const cmd: MemoryCommand = {
      type: 'fact',
      scope: 'repo',
      repoId: 'unknown-repo',
      statement: 'Something about unknown repo',
      raw: 'save as fact for unknown-repo: Something about unknown repo',
    };

    await handleMemoryCommand(cmd, { orgId: 'default' });

    expect(resolveRepoAlias).toHaveBeenCalledWith('unknown-repo');
    expect(mockRepo.createArtifact).toHaveBeenCalledWith(
      expect.objectContaining({ repoId: 'unknown-repo' }),
    );
  });
});
