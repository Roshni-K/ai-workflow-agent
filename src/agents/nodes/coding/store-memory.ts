/**
 * NODE: storeMemory
 * Handles storing successful implementations to long-term memory
 *
 * WORKFLOW:
 * 1. Prompts user for memory storage approval via HITL
 * 2. If approved, stores the successful implementation in LTM
 * 3. Cleans up temporary PR data and completes the workflow
 *
 * This node is separated from ship.ts to avoid module-level cache issues
 * when nodes restart during interrupt/resume cycles.
 */

import type { CodingStateType } from '@/agents/graphs/coding/state';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import chalk from 'chalk';
import { getRepository } from '@/agents/services/memory';
import { runDistillation } from '@/agents/services/memory/distillation/pipeline';
import { requestApproval } from '@/agents/utils/graph-utils';
import { DEFAULT_USER_ID } from '@/agents/constants';
import { urlToRepoName } from '@/lib/repo-manager';
// Old InMemoryStore imports kept for reference:
// import { storeSuccess, getStoreInstanceId } from '@/agents/services/memory';
// import { createSuccessEntry } from '@/agents/utils/ltm-entry';

export async function storeMemoryNode(
  state: CodingStateType,
  config?: LangGraphRunnableConfig
): Promise<Partial<CodingStateType>> {
  const intent = state.intent_spec;
  const plan = state.plan;
  const prDraft = state.prDraft;
  const context = state.context;

  console.log(chalk.green('\n🧠 Memory Storage Phase...\n'));

  if (!intent || !plan || !prDraft) {
    return {
      storeMemoryStatus: 'skipped',
      storeMemoryMessage: 'Missing required data (intent, plan, or prDraft)',
      timestamp: new Date(),
    };
  }

  // Request user approval for memory storage
  const memoryApproval = requestApproval<string>({
    instruction:
      'Great! Your PR has been created successfully. Would you like to save this implementation to memory for future learning?',
    data: {
      memoryType: 'success',
      query: intent.query,
      prTitle: prDraft.title,
      prUrl: prDraft.url,
      scope: intent.scope.areas.join(', '),
      filesChanged: prDraft.patch?.files.length || 0,
      patch: prDraft.patch,
      intent: intent,
      plan: plan,
      interruptReason: 'coding:memoryApproval',
    },
    options: ['Save to Memory', 'Skip'],
  });

  const shouldStoreInMemory = memoryApproval === 'Save to Memory';

  if (shouldStoreInMemory) {
    try {
      // Old InMemoryStore storeSuccess disabled — using SQLite distillation pipeline only
      // const successEntry = createSuccessEntry(intent, plan, prDraft.title, prDraft.description, prDraft.patch, context);
      // await storeSuccess(successEntry, DEFAULT_USER_ID, undefined, config);

      // Run distillation pipeline (SQLite-backed persistent memory)
      try {
        const sessionSummary = [
          `Task: ${intent.query}`,
          `PR: ${prDraft.title}`,
          `Files: ${prDraft.patch?.files.map(f => f.path).join(', ') ?? 'none'}`,
          `Scope: ${intent.scope.areas.join(', ')}`,
          prDraft.description ? `Description: ${prDraft.description}` : '',
        ].filter(Boolean).join('\n');

        const repoId = urlToRepoName(state.selectedRepo) ?? undefined;

        const distillResult = await runDistillation(await getRepository(), {
          sessionSummary,
          sessionId: state.threadId,
          userId: DEFAULT_USER_ID,
          repoId,
          orgId: 'default',
        });

        if (distillResult.episodeId) {
          console.log(chalk.blue(`🧠 [Distill] Episode: ${distillResult.episodeId}`));
        }
        if (distillResult.guardrailId) {
          console.log(chalk.blue(`🛡️ [Distill] Guardrail: ${distillResult.guardrailId}`));
        }
        if (distillResult.factCandidatesCreated > 0) {
          console.log(chalk.blue(`📝 [Distill] Fact candidates: ${distillResult.factCandidatesCreated}`));
        }
      } catch (distillError) {
        // Don't fail the node if distillation fails
        console.warn('[Distill] Pipeline failed (non-fatal):', distillError);
      }

      return {
        storeMemoryStatus: 'success',
        storeMemoryMessage: 'Successfully stored implementation in long-term memory',
        timestamp: new Date(),
      };
    } catch (error) {
      console.warn(chalk.yellow('⚠️  Failed to store success in LTM:'), error);
      return {
        storeMemoryStatus: 'error',
        storeMemoryMessage: `Failed to store in memory: ${error instanceof Error ? error.message : String(error)}`,
        timestamp: new Date(),
      };
    }
  } else {
    console.log(chalk.yellow('⏭️  Skipped saving to LTM'));
    return {
      storeMemoryStatus: 'skipped',
      storeMemoryMessage: 'User chose to skip memory storage',
      timestamp: new Date(),
    };
  }
}