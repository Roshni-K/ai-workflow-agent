/**
 * NODE: incorporateHumanGuidance
 * Shows validation results and requests user feedback with retry option
 */

import type { CodingStateType } from '@/agents/graphs/coding/state';
import { requestApproval } from '@/agents/utils/graph-utils';
import { cleanupSandbox } from '@/agents/utils/sandbox-utils';
import {
  MANUAL_APPROVAL_INSTRUCTION,
  MANUAL_APPROVAL_OPTION_CONTINUE,
  MANUAL_APPROVAL_OPTION_DISCARD,
} from '@/lib/constants/texts';

export async function manualApprovalNode(
  state: CodingStateType
): Promise<Partial<CodingStateType>> {
  const sandboxDir = state.sandboxDir;

  const decision = requestApproval<string>({
    instruction: MANUAL_APPROVAL_INSTRUCTION,
    data: { interruptReason: 'coding:manualApproval' },
    options: [MANUAL_APPROVAL_OPTION_CONTINUE, MANUAL_APPROVAL_OPTION_DISCARD],
  });

  const shouldContinue =
    decision.toLowerCase().trim() === MANUAL_APPROVAL_OPTION_CONTINUE.toLowerCase();

  if (!shouldContinue) {
    // Cleanup sandbox for fresh regeneration
    if (sandboxDir) {
      await cleanupSandbox(sandboxDir);
    }

    return {
      humanDecision: 'reject',
    };
  }

  return {
    humanDecision: 'approve',
  };
}
