/**
 * Handle Memory Command
 *
 * Creates a memory artifact from an explicit user command.
 * Generates embedding and auto-extracts tags.
 */

import { createVertexAIEmbeddings } from '@/agents/utils/vertex-embeddings';
import { getRepository } from '../index';
import { extractTags } from '../tag-extractor';
import { urlToRepoName } from '@/lib/repo-manager';
import { resolveRepoAlias } from '@/lib/repo-registry';
import type { MemoryCommand } from './memory-command-parser';

const EMBEDDING_MODEL = process.env.VERTEX_EMBEDDING_MODEL || 'text-embedding-005';

interface HandleContext {
  selectedRepo?: string;
  orgId: string;
  userId?: string;
}

export async function handleMemoryCommand(
  cmd: MemoryCommand,
  ctx: HandleContext,
): Promise<string> {
  const repo = await getRepository();

  // Use command-specified repoId, fall back to selected repo name.
  // Resolve short aliases (e.g., "my-repo") to canonical names (e.g., "my-org-my-repo")
  // so retrieval filters match what's stored.
  const rawRepoId = cmd.repoId ?? (urlToRepoName(ctx.selectedRepo) || undefined);
  const repoId = rawRepoId ? await resolveRepoAlias(rawRepoId) : undefined;

  const artifact = await repo.createArtifact({
    type: cmd.type,
    scope: cmd.scope,
    orgId: ctx.orgId,
    repoId,
    ownerUserId: ctx.userId,
    title: cmd.statement.slice(0, 100),
    content: cmd.statement,
    tags: extractTags(cmd.statement, [cmd.type]),
    confidence: 1.0,
    validated: true,
    source: 'explicit',
  });

  // Generate embedding (non-fatal)
  try {
    const embeddings = createVertexAIEmbeddings({ model: EMBEDDING_MODEL });
    const embedding = await embeddings.embedQuery(cmd.statement);
    await repo.updateArtifact(artifact.id, { embedding });
  } catch {
    // Embedding generation is optional
  }

  await repo.logEvent('explicit_memory_created', {
    artifactId: artifact.id,
    type: cmd.type,
    scope: cmd.scope,
    repoId,
  });

  const scopeLabel = cmd.scope === 'org' ? 'organization' : cmd.scope === 'user' ? 'your preferences' : (repoId ?? 'repo');
  return `Saved ${cmd.type} to ${scopeLabel}: "${cmd.statement}"`;
}
