/**
 * NODE 1: research
 * Analyzes codebase to understand architecture and relevant code
 */

import type { CodingStateType } from '@/agents/graphs/coding/state';
import { HumanMessage } from '@langchain/core/messages';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import chalk from 'chalk';
import { createLLMAgent } from '@/agents/services/llm';
import { NODE_NAMES } from '@/agents/services/tracing/constants';
import { loadPrompt } from '@/agents/utils/prompt-loader';
import { buildResearchContext } from '@/agents/services/context-manager';
import filesystemTools from '@/agents/tools/filesystem/tools';
import { CODING_CONFIG } from '@/agents/config';
import { ResearchOutputSchema, type ResearchOutput } from '@/agents/types/schemas';
import { StatusIcon } from '@/agents/utils/status-writer';
import { ProgressTracker } from '@/agents/utils/progress-tracker';
import { urlToRepoName } from '@/lib/repo-manager';
import * as texts from '@/lib/constants/texts';

export async function researchNode(
  state: CodingStateType,
  config?: LangGraphRunnableConfig
): Promise<Partial<CodingStateType>> {
  const { intent_spec, threadId, planFeedback, plan, selectedRepo } = state;

  console.log(
    chalk.blue(`\n🔍 Starting research phase...${planFeedback ? ' (with plan feedback)' : ''}`)
  );

  try {

  // Initialize progress tracker for real-time updates
  const tracker = new ProgressTracker(
    config,
    `research_${threadId}`,
    texts.PROGRESS_RESEARCH_ANALYZING,
    StatusIcon.SEARCH
  );

  // Convert selectedRepo URL to directory name for context manager
  const repoName = urlToRepoName(selectedRepo);

  // Step 1: Semantic Search
  const searchId = tracker.start(texts.PROGRESS_RESEARCH_SEMANTIC_SEARCH, {
    repository: repoName || undefined,
    query: intent_spec.query,
  });

  const contextBundle = await buildResearchContext(intent_spec, threadId, repoName, config);

  // Complete semantic search with retrieval results
  tracker.complete(searchId, {
    snippetsFound: contextBundle.snippets.length,
    topMatches: contextBundle.snippets.map((s) => ({
      file: s.provenance.source.file || 'unknown',
      score: s.score,
    })),
  });

  // Step 2: Ranking (instant, show as completed immediately)
  tracker.addCompleted(texts.PROGRESS_RESEARCH_RANKING, {
    snippetsFiltered: contextBundle.snippets.length,
    confidenceScore: contextBundle.confidence,
    tokensBudget: {
      used: contextBundle.tokenStats.input,
      total: intent_spec.budgets.tokens,
    },
  });

  // Step 3: Show final context being sent to LLM
  tracker.addCompleted(texts.PROGRESS_RESEARCH_CONTEXT_PREPARED, {
    filesInContext: contextBundle.fileReferences.length,
    totalTokens: contextBundle.tokenStats.input,
    files: contextBundle.snippets.map((s) => ({
      file: s.provenance.source.file || 'unknown',
      score: s.score,
    })),
  });

  let contextPrompt = contextBundle.promptText;
  if (planFeedback && plan) {
    contextPrompt += `\n\n## Previous Plan (Rejected)\n\n${JSON.stringify(plan, null, 2)}\n\n## Human Feedback on Previous Plan\n\n${planFeedback}\n\nPlease conduct research considering this feedback and improve upon the previous plan.`;
  } else if (planFeedback) {
    contextPrompt += `\n\n## Human Feedback on Previous Plan\n\n${planFeedback}\n\nPlease conduct research with this feedback in mind.`;
  }

  // Load system prompt for research node
  const systemPrompt = await loadPrompt('research.system');

  // Create LLM agent with filesystem tools and structured output
  const researchAgent = createLLMAgent({
    model: CODING_CONFIG.RESEARCH.MODEL,
    systemPrompt,
    tools: filesystemTools,
    temperature: CODING_CONFIG.RESEARCH.TEMPERATURE,
    structuredOutput: ResearchOutputSchema,
    nodeName: NODE_NAMES.RESEARCH_CODE,
  });

  // Step 4: LLM Analysis
  const llmId = tracker.start(texts.PROGRESS_RESEARCH_LLM_ANALYSIS, {
    model: CODING_CONFIG.RESEARCH.MODEL,
    tools: filesystemTools.map((t) => t.name),
  });

  console.log(chalk.blue(`🔄 Invoking research model with ${filesystemTools.length} tools...`));

  const rawResult = await researchAgent.invoke({
    messages: [new HumanMessage(contextPrompt)],
  }, config);

  // Complete LLM analysis
  tracker.complete(llmId);

  console.log(chalk.cyan(`📊 Research result type: ${typeof rawResult}`));
  console.log(chalk.cyan(`📊 Research result structure:`, rawResult ? Object.keys(rawResult) : 'null'));

  if (!rawResult) {
    throw new Error('Research LLM returned null or undefined result');
  }

  const result = rawResult as ResearchOutput;

  // Extract research report from structured output
  const researchContent = result.report;

    console.log('✅ Research complete\n');

    // Debug: Log research output
    console.log(chalk.yellow('\n📄 RESEARCH OUTPUT:'));
    console.log(chalk.gray('─'.repeat(80)));
    console.log(researchContent);
    console.log(chalk.gray('─'.repeat(80)));


    return {
      research: researchContent,
      timestamp: new Date(),
    };

  } catch (error) {
    console.error(chalk.red('❌ Research failed:'), error);
    throw error;
  }
}
