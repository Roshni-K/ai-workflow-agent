/**
 * NODE 2: plan (split into two nodes)
 *
 * planNode — generates the plan via LLM and saves it to state.
 * planApprovalNode — requests human approval via interrupt().
 *
 * Splitting avoids re-running the expensive LLM call on resume:
 * LangGraph re-executes the interrupted node from the top, so if the
 * interrupt lives in a separate node the plan is already persisted in
 * state and the LLM is never invoked twice.
 */

import type { CodingStateType } from '@/agents/graphs/coding/state';
import type { ExecutionPlan } from '@/agents/types/contracts';
import { HumanMessage } from '@langchain/core/messages';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import chalk from 'chalk';
import { createLLMAgent } from '@/agents/services/llm';
import { NODE_NAMES } from '@/agents/services/tracing/constants';
import { loadPrompt } from '@/agents/utils/prompt-loader';
import { buildPlanContext } from '@/agents/services/context-manager';
import { requestApproval } from '@/agents/utils/graph-utils';
import { ExecutionPlanSchema, type PlanOutput } from '@/agents/types/schemas';
import { CODING_CONFIG } from '@/agents/config';
import * as stream from '@/agents/utils/status-writer';
import { StatusIcon } from '@/agents/utils/status-writer';
import { ProgressTracker } from '@/agents/utils/progress-tracker';
import { getRepository } from '@/agents/services/memory';
import { urlToRepoName } from '@/lib/repo-manager';
import * as texts from '@/lib/constants/texts';

const MAX_PLAN_RETRIES = 3;

/**
 * Generates the implementation plan via LLM and persists it to state.
 * Does NOT interrupt — the plan is checkpointed before the approval node runs.
 */
export async function planNode(
  state: CodingStateType,
  config?: LangGraphRunnableConfig
): Promise<Partial<CodingStateType>> {
  const {
    intent_spec,
    research,
    threadId,
    planRetryCount = 0,
    plan,
    planFeedback,
    selectedRepo,
  } = state;

  if (!research) {
    throw new Error('Research must be completed before planning');
  }

  console.log('\n📋 Starting planning phase...');

  const tracker = new ProgressTracker(
    config,
    `plan_${threadId}`,
    texts.PROGRESS_PLAN_CREATING,
    StatusIcon.PLAN
  );

  const contextId = tracker.start(texts.PROGRESS_PLAN_BUILDING_CONTEXT, {
    hasResearch: !!research,
    hasFeedback: !!planFeedback,
    retryAttempt: planRetryCount + 1,
  });

  const repoName = urlToRepoName(selectedRepo);

  const contextBundle = await buildPlanContext(
    { content: research, createdAt: new Date().toISOString() },
    intent_spec,
    threadId,
    plan || undefined,
    planFeedback || undefined,
    config,
    repoName
  );

  tracker.complete(contextId, {
    tokensUsed: contextBundle.tokenStats.input,
    confidence: contextBundle.confidence,
  });

  const promptId = tracker.start(texts.PROGRESS_PLAN_LOADING_PROMPT, {
    promptName: 'plan.system',
  });

  const systemPrompt = await loadPrompt('plan.system');

  tracker.complete(promptId);

  const llmId = tracker.start(texts.PROGRESS_PLAN_GENERATING, {
    model: CODING_CONFIG.PLAN.MODEL,
    temperature: CODING_CONFIG.PLAN.TEMPERATURE,
    outputType: 'structured',
  });

  const planModel = createLLMAgent({
    model: CODING_CONFIG.PLAN.MODEL,
    systemPrompt,
    temperature: CODING_CONFIG.PLAN.TEMPERATURE,
    structuredOutput: ExecutionPlanSchema,
    nodeName: NODE_NAMES.PLAN_STEPS,
  });

  console.log(chalk.blue(`🔄 Invoking planning model...`));

  const rawPlanResult = await planModel.invoke(
    {
      messages: [new HumanMessage(contextBundle.promptText)],
    },
    config
  );

  tracker.complete(llmId);

  console.log(chalk.cyan(`📊 Plan result type: ${typeof rawPlanResult}`));
  console.log(
    chalk.cyan(`📊 Plan result structure:`, rawPlanResult ? Object.keys(rawPlanResult) : 'null')
  );
  if (!rawPlanResult) {
    throw new Error('Planning LLM returned null or undefined result');
  }

  const planResult = rawPlanResult as PlanOutput;

  const executionPlan: ExecutionPlan = {
    path: 'state://plan',
    steps: planResult.steps.map((step) => ({
      description: step.description,
      objective: step.objective,
      query: step.query,
      filesToModify: step.filesToModify,
      filesToAdd: step.filesToAdd,
      filesToDelete: step.filesToDelete,
      successCriteria: step.successCriteria,
      constraints: {
        implementationDetails: step.implementationDetails,
        ...step.constraints,
      },
    })),
    currentStepIndex: 0,
    memoriesApplied: planResult.memoriesApplied || [],
  };

  if (executionPlan.memoriesApplied && executionPlan.memoriesApplied.length > 0) {
    console.log(
      chalk.blue(
        `🛡️ [Memory] Plan acknowledged ${executionPlan.memoriesApplied.length} memory item(s):`
      )
    );
    executionPlan.memoriesApplied.forEach((g, i) => console.log(chalk.gray(`   ${i + 1}. ${g}`)));
    tracker.addCompleted(texts.PROGRESS_PLAN_MEMORY_APPLIED(executionPlan.memoriesApplied.length), {
      memoriesCount: executionPlan.memoriesApplied.length,
    });
  }

  tracker.addCompleted(texts.PROGRESS_PLAN_VALIDATION, {
    totalSteps: executionPlan.steps.length,
    stepsOverview: executionPlan.steps.map((s, i) => ({
      step: i + 1,
      description: s.description,
      filesToModify: s.filesToModify?.length || 0,
      filesToAdd: s.filesToAdd?.length || 0,
    })),
  });
  console.log('✅ Plan complete\n');
  console.log(chalk.yellow('\n📋 PLAN OUTPUT (parsed):'));
  console.log(chalk.gray('─'.repeat(80)));
  console.log(JSON.stringify(executionPlan, null, 2));
  console.log(chalk.gray('─'.repeat(80)));

  // Save plan to state — this gets checkpointed before planApproval runs
  return {
    plan: executionPlan,
    planFeedback: undefined,
    timestamp: new Date(),
  };
}

/**
 * Requests human approval for the plan via interrupt().
 * On resume, LangGraph re-executes this node — but since the plan is
 * already in state (saved by planNode), no LLM call is repeated.
 */
export async function planApprovalNode(
  state: CodingStateType,
  config?: LangGraphRunnableConfig
): Promise<Partial<CodingStateType>> {
  const { intent_spec, plan, planRetryCount = 0 } = state;

  if (!plan) {
    throw new Error('Plan must be generated before requesting approval');
  }

  console.log('[PLAN_APPROVAL] Requesting approval...');
  const decision = requestApproval<string>({
    instruction: texts.PROGRESS_PLAN_REVIEW_INSTRUCTION(planRetryCount + 1, MAX_PLAN_RETRIES),
    data: { plan, query: intent_spec.query, interruptReason: 'coding:planApproval' },
    options: ['approve', 'feedback'],
  });

  console.log('[PLAN_APPROVAL] Received decision from interrupt:', decision);
  const isApproved = decision.toLowerCase().trim() === 'approve';
  console.log('[PLAN_APPROVAL] Is approved?', isApproved);

  // If not approved and retries left, go back to research with feedback
  if (!isApproved && planRetryCount < MAX_PLAN_RETRIES - 1) {
    console.log(
      chalk.yellow(
        `\n📝 Feedback received. Re-doing research and planning (attempt ${planRetryCount + 2}/${MAX_PLAN_RETRIES})...\n`
      )
    );
    return {
      planFeedback: decision,
      planRetryCount: planRetryCount + 1,
      needsResearch: true,
      timestamp: new Date(),
    };
  }

  // If max retries reached and not approved, reject
  if (!isApproved) {
    console.log(chalk.red(`❌ Plan not approved after ${MAX_PLAN_RETRIES} attempts. Ending.`));
    return {
      planRejected: true,
      timestamp: new Date(),
    };
  }

  // Approved — proceed
  console.log('[PLAN_APPROVAL] Plan approved! Returning state update...');
  stream.writeSuccess(config, texts.PROGRESS_PLAN_APPROVED);

  // Track which memories were actually used (acknowledged by LLM during planning)
  if (plan.memoriesApplied && plan.memoriesApplied.length > 0) {
    try {
      const repo = await getRepository();
      console.log(
        chalk.blue(
          `[Memory] Incrementing success count for ${plan.memoriesApplied.length} applied memory artifact(s)`
        )
      );

      for (const memoryId of plan.memoriesApplied) {
        try {
          await repo.incrementSuccessCount(memoryId);
        } catch (error) {
          console.warn(
            chalk.yellow(`[Memory] Failed to increment success count for ${memoryId}:`),
            error
          );
        }
      }
    } catch (error) {
      console.warn(
        chalk.yellow('[Memory] Failed to access repository for success count tracking:'),
        error
      );
    }
  }

  const stateUpdate = {
    currentStepIndex: 0,
    planFeedback: undefined,
    planRetryCount: 0,
    needsResearch: false,
    planRejected: false,
    timestamp: new Date(),
  };
  console.log('[PLAN_APPROVAL] State update:', JSON.stringify(stateUpdate, null, 2));
  return stateUpdate;
}
