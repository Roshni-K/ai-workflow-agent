/**
 * Coding Subgraph Definition
 *
 * Implements the Coding flow from the mermaid diagram using LangGraph StateGraph.
 */

import { StateGraph, START, END, type BaseCheckpointSaver } from '@langchain/langgraph';
import { CodingState } from './state';
import { researchNode } from '@/agents/nodes/coding/research';
import { planNode, planApprovalNode } from '@/agents/nodes/coding/plan';
import { buildImplementationContextNode } from '@/agents/nodes/coding/buildImplementationContext';
import { generateCodeNode } from '@/agents/nodes/coding/generateCode';
import { applyPatchNode } from '@/agents/nodes/coding/applyPatch';
import { validateCodePatch } from '@/agents/services/validation/nodes/validateCodePatch';
import { updateTodoAfterSuccessNode } from '@/agents/nodes/coding/updateTodoAfterSuccess';
import { updateContextWithErrorsNode } from '@/agents/nodes/coding/updateContextWithErrors';
import { hitlNode } from '@/agents/nodes/shared/hitl';
import { shipNode } from '@/agents/nodes/coding/ship';
import { storeMemoryNode } from '@/agents/nodes/coding/store-memory';
import { getCheckpointer } from '@/agents/services/memory/checkpointer';
import { showSandboxChangesNode } from '@/agents/nodes/coding/showSandboxChanges';
import { MAX_CODEGEN_RETRIES } from '@/agents/services/intent/constants';
import { manualApprovalNode } from '@/agents/nodes/coding/manualApproval';
import { traceNode } from '@/agents/services/tracing';

/**
 * Check if more steps in plan
 * After updateTodo increments currentStepIndex, we check if that index is valid
 */
function hasMoreSteps(state: typeof CodingState.State): string {
  const stepsLength = state.plan?.steps?.length ?? 0;
  return state.currentStepIndex < stepsLength ? 'nextStep' : 'done';
}

/**
 * Route after plan approval
 */
function routeAfterPlan(state: typeof CodingState.State): string {
  console.log('[ROUTING] routeAfterPlan called with state:', {
    planRejected: state.planRejected,
    needsResearch: state.needsResearch,
    hasPlan: !!state.plan,
  });

  if (state.planRejected) {
    console.log('[ROUTING] → Routing to END (plan rejected)');
    return 'end';
  }
  if (state.needsResearch) {
    console.log('[ROUTING] → Routing to researchCode (needs more research)');
    return 'researchCode';
  }
  console.log('[ROUTING] → Routing to buildContext (plan approved)');
  return 'buildContext';
}

/**
 * Route based on human decision
 */
function routeHumanDecision(state: typeof CodingState.State): string {
  switch (state.humanDecision) {
    case 'approve':
      return 'ship';
    case 'reject':
      return 'end';
    default:
      throw new Error('Invalid human decision');
  }
}

/**
 * Route after validation
 * If validation fails and retries < MAX_CODEGEN_RETRIES, retry with updateErrors
 * If max retries exceeded, go to manual approval (HITL)
 * If validation passes, ship directly
 */
function routeAfterValidation(state: typeof CodingState.State): string {
  const retryCount = state.validationRetryCount || 0;
  
  // If validation passed, ship directly
  if (state.validationResult?.passed) {
    return 'ship';
  }
  
  // If validation failed but we haven't exceeded retry limit, retry
  if (retryCount < MAX_CODEGEN_RETRIES) {
    return 'retry';
  }
  
  // Max retries exceeded - go to manual approval/HITL
  return 'manualApproval';
}

/**
 * Build Coding Subgraph
 *
 * Flow:
 * research → plan → buildContext → generateCode → applyPatch → showSandboxChanges → updateTodo
 *                        ↑                                                              ↓
 *                        |                                                    [more steps?]
 *                        |                                              yes ↙         ↓ no
 *                        |                                    [next step loop]    validate (ALL files)
 *                        |                                                              ↓
 *                        |                                                      manualApproval (interrupt)
 *                        |                                                              ↓
 *                        |                                              [feedback or continue?]
 *                        |                                                              ↓
 *                    [feedback (retry < 3)] ←──────────────────────────────→ [passed/continue] → ship → storeMemory → END
 *                                                                                      ↓
 *                                                                              [failed] → [retry < 3?]
 *                                                                                         ↓ yes
 *                                                                              updateContextWithErrors
 *                                                                                         ↓ no
 *                                                                                      HITL → [decision]
 *
 * @param checkpointer - Optional checkpointer for state persistence.
 *                       If not provided, uses default MemorySaver.
 *                       When using langgraph-cli, checkpointer is auto-provided.
 */
export async function buildCodingGraph(checkpointer?: BaseCheckpointSaver) {
  const graph = new StateGraph(CodingState)
    // Add all nodes with node-tracing
    .addNode('researchCode', traceNode(researchNode, 'researchCode'))
    .addNode('planSteps', traceNode(planNode, 'planSteps'))
    .addNode('planApproval', traceNode(planApprovalNode, 'planApproval'))
    .addNode('buildContext', traceNode(buildImplementationContextNode, 'buildContext'))
    .addNode('generateCode', traceNode(generateCodeNode, 'generateCode'))
    .addNode('applyPatch', traceNode(applyPatchNode, 'applyPatch'))
    .addNode('showSandboxChanges', traceNode(showSandboxChangesNode, 'showSandboxChanges'))
    .addNode('validate', traceNode(validateCodePatch, 'validate'))
    .addNode('updateErrors', traceNode(updateContextWithErrorsNode, 'updateErrors'))
    .addNode('manualApproval', traceNode(manualApprovalNode, 'manualApproval'))
    .addNode('updateTodo', traceNode(updateTodoAfterSuccessNode, 'updateTodo'))
    .addNode('hitl', traceNode(hitlNode, 'hitl'))
    .addNode('ship', traceNode(shipNode, 'ship'))
    .addNode('storeMemory', traceNode(storeMemoryNode, 'storeMemory'))

    // Define flow
    .addEdge(START, 'researchCode')
    .addEdge('researchCode', 'planSteps')
    .addEdge('planSteps', 'planApproval')
    // Plan approval routing: approved->buildContext, retry->researchCode, rejected->END
    .addConditionalEdges('planApproval', routeAfterPlan, {
      buildContext: 'buildContext',
      researchCode: 'researchCode',
      end: END,
    })
    .addEdge('buildContext', 'generateCode')
    .addEdge('generateCode', 'applyPatch')
    .addEdge('applyPatch', 'showSandboxChanges')
    .addEdge('showSandboxChanges', 'updateTodo')

    // Check for more steps - if done, validate before shipping
    .addConditionalEdges('updateTodo', hasMoreSteps, {
      nextStep: 'buildContext',
      done: 'validate',
    })

    // After validation, either ship (passed), retry (failed < max), or manual approval (max exceeded)
    .addConditionalEdges('validate', routeAfterValidation, {
      ship: 'ship',           // validation passed
      retry: 'updateErrors',  // validation failed, retry < MAX_CODEGEN_RETRIES
      manualApproval: 'manualApproval', // validation failed, max retries exceeded
    })

    .addConditionalEdges('manualApproval', routeHumanDecision, {
      ship: 'ship',
      end: END,
    })

    // Retry loop
    .addEdge('updateErrors', 'generateCode')

    // HITL routing (for max retries exceeded)
    .addConditionalEdges('hitl', routeHumanDecision, {
      incorporateGuidance: 'hitl',
      ship: 'ship',
      end: END,
    })

    .addEdge('ship', 'storeMemory')
    .addEdge('storeMemory', END);

  return graph.compile({
    checkpointer: checkpointer ?? await getCheckpointer(),
    // Note: We use interrupt() inside nodes (like planNode) for dynamic interrupts
    // No need for interruptBefore since we have granular control in node code
  });
}
