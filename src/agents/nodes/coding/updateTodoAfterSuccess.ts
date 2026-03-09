/**
 * NODE 7: updateTodoAfterSuccess
 *
 * update todo.md mark DONE
 * increment currentStepIndex
 * Output: plan with next step
 */

import type { CodingStateType } from '@/agents/graphs/coding/state';
import chalk from 'chalk';

export async function updateTodoAfterSuccessNode(
  state: CodingStateType
): Promise<Partial<CodingStateType>> {
  const { plan, currentStepIndex } = state;

  if (!plan) {
    throw new Error('Plan must exist to update todo');
  }

  const currentStep = plan.steps[currentStepIndex];
  console.log(chalk.green(`✅ Step ${currentStepIndex + 1} completed: ${currentStep.description}`));

  // Increment to next step
  const nextStepIndex = currentStepIndex + 1;

  // Check if there are more steps
  if (nextStepIndex < plan.steps.length) {
    console.log(chalk.blue(`\n📋 Moving to step ${nextStepIndex + 1}/${plan.steps.length}`));
  } else {
    console.log(chalk.green('\n🎉 All steps completed!'));
  }

  return {
    currentStepIndex: nextStepIndex,
    retryCount: 0, // Reset retry count for next step
    validationResult: undefined, // Clear validation result
    timestamp: new Date(),
  };
}
