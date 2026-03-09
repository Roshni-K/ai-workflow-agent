/**
 * Handle Forget Command
 *
 * Executes forget/decay operations from chat-based commands
 * and returns natural language confirmation messages.
 */

import { getRepository } from '../index';
import {
  calculateHealth,
  shouldDeprecate,
  shouldArchive,
  detectConflicts,
  DECAY_RULES,
} from '../decay';
import type { ForgetCommand } from './memory-command-parser';

export async function handleForgetCommand(cmd: ForgetCommand): Promise<string> {
  const repo = await getRepository();

  switch (cmd.action) {
    case 'forget': {
      if (!cmd.targetId) return 'Please specify a memory ID to forget.';
      const artifact = await repo.getArtifact(cmd.targetId);
      if (!artifact) return `Memory "${cmd.targetId}" not found.`;

      await repo.updateArtifact(artifact.id, { status: 'archived' });
      await repo.logEvent('memory_archived_via_chat', { artifactId: artifact.id });
      return `Archived ${artifact.type} memory "${artifact.title}" (${artifact.id}).`;
    }

    case 'archive-deprecated': {
      const deprecated = await repo.listArtifacts({ status: 'deprecated', limit: 10000 });
      if (deprecated.length === 0) return 'No deprecated memories to archive.';

      for (const artifact of deprecated) {
        await repo.updateArtifact(artifact.id, { status: 'archived' });
      }
      await repo.logEvent('deprecated_batch_archived', { count: deprecated.length });
      return `Archived ${deprecated.length} deprecated memor${deprecated.length === 1 ? 'y' : 'ies'}.`;
    }

    case 'run-decay': {
      const summary = { deprecated: 0, archived: 0, conflicts: 0, checked: 0 };

      // Deprecate active artifacts past TTL with low usage
      const active = await repo.listArtifacts({ status: 'active', limit: 10000 });
      for (const artifact of active) {
        summary.checked++;
        if (shouldDeprecate(artifact)) {
          await repo.updateArtifact(artifact.id, { status: 'deprecated' });
          summary.deprecated++;
        }
      }

      // Archive deprecated artifacts past archive TTL
      const deprecated = await repo.listArtifacts({ status: 'deprecated', limit: 10000 });
      for (const artifact of deprecated) {
        summary.checked++;
        if (shouldArchive(artifact)) {
          await repo.updateArtifact(artifact.id, { status: 'archived' });
          summary.archived++;
        }
      }

      // Detect pattern-guardrail conflicts
      const patterns = await repo.listArtifacts({ type: 'pattern', status: 'active', limit: 10000 });
      const guardrails = await repo.listArtifacts({ type: 'guardrail', status: 'active', limit: 10000 });
      const conflictResults = detectConflicts(patterns, guardrails);
      for (const conflict of conflictResults) {
        const pattern = await repo.getArtifact(conflict.patternId);
        if (pattern) {
          await repo.updateArtifact(conflict.patternId, {
            status: 'deprecated',
            conflictsWith: [...pattern.conflictsWith, conflict.guardrailId],
          });
          summary.conflicts++;
        }
      }

      if (summary.deprecated > 0 || summary.archived > 0 || summary.conflicts > 0) {
        await repo.logEvent('decay_job_completed', {
          deprecated: summary.deprecated,
          archived: summary.archived,
          conflictsFound: summary.conflicts,
          checked: summary.checked,
          source: 'chat',
        });
      }

      const parts: string[] = [`Decay job complete. Checked ${summary.checked} memories.`];
      if (summary.deprecated > 0) parts.push(`Deprecated: ${summary.deprecated}`);
      if (summary.archived > 0) parts.push(`Archived: ${summary.archived}`);
      if (summary.conflicts > 0) parts.push(`Conflicts resolved: ${summary.conflicts}`);
      if (summary.deprecated === 0 && summary.archived === 0 && summary.conflicts === 0) {
        parts.push('All memories are healthy.');
      }
      return parts.join('\n');
    }

    case 'show-health': {
      const active = await repo.listArtifacts({ status: 'active', limit: 10000 });
      if (active.length === 0) return 'No active memories found.';

      const healthItems = active
        .map((a) => ({ artifact: a, ...calculateHealth(a) }))
        .sort((a, b) => a.health - b.health);

      const atRisk = healthItems.filter((h) => h.health < 75);

      const lines: string[] = [`Memory Health: ${active.length} active memories`];

      if (atRisk.length === 0) {
        lines.push('All memories are healthy (>75%).');
      } else {
        lines.push(`${atRisk.length} memor${atRisk.length === 1 ? 'y' : 'ies'} at risk:`);
        for (const item of atRisk.slice(0, 10)) {
          const protection = item.protected ? ' [protected]' : '';
          lines.push(
            `  ${item.health}% — ${item.artifact.type}: "${item.artifact.title}" (${item.daysSinceUse}d idle, ${item.artifact.successCount} uses)${protection}`,
          );
        }
        if (atRisk.length > 10) {
          lines.push(`  ... and ${atRisk.length - 10} more`);
        }
      }

      // Summary by type
      const byType = new Map<string, number>();
      for (const item of healthItems) {
        byType.set(item.artifact.type, (byType.get(item.artifact.type) ?? 0) + 1);
      }
      lines.push(
        `\nBy type: ${[...byType.entries()].map(([t, c]) => `${t}(${c})`).join(', ')}`,
      );
      lines.push(
        `Decay rules: ${Object.entries(DECAY_RULES).map(([t, r]) => `${t}: ${r.deprecateAfterDays}d/${r.archiveAfterDays}d, min ${r.minSuccessCount} uses`).join(' | ')}`,
      );

      return lines.join('\n');
    }

    default:
      return 'Unknown forget command.';
  }
}
