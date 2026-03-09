/**
 * NODE 3: buildImplementationContext
 *
 * read plan.md current step
 * read research.md
 * cm.buildImplementationContext
 * create todo.md IN PROGRESS
 * Output: contextBundle
 * WRITE: STM task state
 */

import type { CodingStateType } from '@/agents/graphs/coding/state';
import { buildImplementationContext } from '@/agents/services/context-manager/index';
import chalk from 'chalk';
import { urlToRepoName } from '@/lib/repo-manager';

export async function buildImplementationContextNode(
  state: CodingStateType
): Promise<Partial<CodingStateType>> {
  const { intent_spec, plan, research, threadId, iteration, selectedRepo } = state;

  console.log(chalk.green('\n🔨 Building implementation context...\n'));

  // Validate required state
  if (!intent_spec || !plan || !research) {
    throw new Error('Intent, plan, and research must exist before building implementation context');
  }

  const currentStep = plan.steps[state.currentStepIndex];
  console.log(
    chalk.blue(
      `\n🔨 Building context for step ${state.currentStepIndex + 1}: ${currentStep.description}`
    )
  );

  // Debug: Log current step details
  console.log(chalk.yellow('\n📝 CURRENT STEP:'));
  console.log(chalk.gray('─'.repeat(80)));
  console.log(JSON.stringify(currentStep, null, 2));
  console.log(chalk.gray('─'.repeat(80)));

  // Convert selectedRepo URL to directory name for context manager
  const repoName = urlToRepoName(selectedRepo);

  // Build implementation context using Context Manager
  const contextBundle = await buildImplementationContext(
    intent_spec,
    plan,
    { content: research, createdAt: new Date().toISOString() },
    threadId,
    iteration || 0,
    repoName
  );

  console.log(chalk.gray(`Context ready with ${contextBundle.snippets.length} snippets`));

  // Debug: Log implementation context prompt
  console.log(chalk.yellow('\n🔨 IMPLEMENTATION CONTEXT PROMPT:'));
  console.log(chalk.gray('─'.repeat(80)));
  console.log(contextBundle.promptText.substring(0, 1000) + '...[truncated]');
  console.log(chalk.gray('─'.repeat(80)));

  // Return updated state with context
  return {
    context: contextBundle,
    timestamp: new Date(),
  };
}
