/**
 * NODE 6: saveToMemory
 *
 * Prompts the user for approval, then stores Q&A interaction to persistent memory
 * via the distillation pipeline — same pattern as the coding graph's storeMemory node.
 *
 * Only triggers when confidence >= 0.7 (answer was meaningful).
 */

import type { QAStateType } from '@/agents/graphs/qa/state';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { getRepository } from '@/agents/services/memory';
import { runDistillation } from '@/agents/services/memory/distillation/pipeline';
import { requestApproval } from '@/agents/utils/graph-utils';
import { DEFAULT_USER_ID } from '@/agents/constants';
import { urlToRepoName } from '@/lib/repo-manager';

const MIN_CONFIDENCE = 0.7;
const SAVE_TO_MEMORY_OPTION = 'Save to Memory';

export async function saveToMemoryNode(
  state: QAStateType,
  _config?: LangGraphRunnableConfig,
): Promise<Partial<QAStateType>> {
  if (state.confidence < MIN_CONFIDENCE || !state.answer) {
    console.log(`[QA Node] saveToMemory: Skipped (confidence=${state.confidence})`);
    return {};
  }

  // Show user what will be saved and ask for approval (HITL interrupt)
  const approval = requestApproval<string>({
    instruction:
      'Your answer is ready! Would you like to save this Q&A to memory for future reference?',
    data: {
      interruptReason: 'qa:saveToMemory',
      memoryType: 'qa',
      query: state.query,
      answer: state.citedAnswer || state.answer,
      confidence: state.confidence,
      sources: state.contextBundle
        ? state.contextBundle.snippets
            .map(s => s.provenance.source.file)
            .filter(Boolean)
            .slice(0, 10)
        : [],
    },
    options: [SAVE_TO_MEMORY_OPTION, 'Skip'],
  });

  if (approval !== SAVE_TO_MEMORY_OPTION) {
    console.log('[QA Node] saveToMemory: User chose to skip');
    return {};
  }

  try {
    const sessionSummary = [
      `Question: ${state.query}`,
      `Answer: ${state.answer.slice(0, 500)}`,
      `Confidence: ${state.confidence}`,
      state.contextBundle
        ? `Sources: ${state.contextBundle.snippets.map(s => s.provenance.source.file).filter(Boolean).join(', ')}`
        : '',
    ].filter(Boolean).join('\n');

    const repoId = urlToRepoName(state.selectedRepo) ?? undefined;

    const result = await runDistillation(await getRepository(), {
      sessionSummary,
      sessionId: state.threadId,
      userId: DEFAULT_USER_ID,
      repoId,
      orgId: 'default',
    });

    if (result.episodeId) {
      console.log(`[QA Node] saveToMemory: Episode stored ${result.episodeId}`);
    }
    if (result.skipped) {
      console.log('[QA Node] saveToMemory: Distillation skipped (below threshold)');
    }
  } catch (error) {
    // Non-fatal — don't break the QA flow
    console.warn('[QA Node] saveToMemory: Failed (non-fatal):', error);
  }

  return {};
}
