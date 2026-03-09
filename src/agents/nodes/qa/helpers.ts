/**
 * Q&A Node Helpers
 *
 * Shared utilities for Q&A nodes to eliminate code duplication.
 * These helpers encapsulate common patterns used across buildContext and expandContext nodes.
 */

import type { QAStateType } from '@/agents/graphs/qa/state';
import type { IntentSpec, ContextBundle } from '@/agents/types/contracts';
import { buildQAContext } from '@/agents/services/context-manager';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { urlToRepoName } from '@/lib/repo-manager';
import { ProgressTracker } from '@/agents/utils/progress-tracker';
import { StatusIcon } from '@/agents/utils/status-writer';
import * as texts from '@/lib/constants/texts';

/**
 * Configuration for Q&A context retrieval
 */
export interface QAContextConfig {
  /** Token budget for context retrieval */
  tokenBudget: number;
  /** Latency budget in milliseconds */
  latencyMs: number;
  /** Base confidence score to use if retrieval fails */
  baseConfidence: number;
  /** Whether to use full mode (expanded search) */
  fullMode: boolean;
}

/**
 * Creates an empty context bundle as a fallback
 */
export function createEmptyContextBundle(): ContextBundle {
  return {
    promptText: '',
    iteration: 0,
    snippets: [],
    provenance: [],
    fileReferences: [],
    tokenStats: { input: 0, output: 0, total: 0 },
    confidence: 0,
  };
}

/**
 * Resolves repository name from state
 */
function resolveRepositoryName(state: QAStateType, nodeName: string): string | null {
  return urlToRepoName(state.selectedRepo);
}

/**
 * Builds an intent specification for Q&A context retrieval
 */
function buildIntent(state: QAStateType, config: QAContextConfig): IntentSpec {
  return {
    type: 'INFO',
    query: state.query,
    scope: {
      areas: [],
      breadth: 'broad',
    },
    budgets: {
      tokens: config.tokenBudget,
      latency_ms: config.latencyMs,
    },
    confidence: config.fullMode ? state.confidence : config.baseConfidence,
  };
}

/**
 * Retrieves Q&A context with proper error handling and progress tracking
 *
 * This is the main helper function that encapsulates the common logic
 * shared between buildContext and expandContext nodes.
 *
 * @param state - Current Q&A state
 * @param config - Configuration for context retrieval
 * @param nodeName - Name of the calling node (for logging)
 * @param langGraphConfig - LangGraph configuration with trace information
 * @returns Partial state update with context bundle and confidence
 */
export async function retrieveQAContext(
  state: QAStateType,
  config: QAContextConfig,
  nodeName: string,
  langGraphConfig?: LangGraphRunnableConfig
): Promise<Partial<QAStateType>> {
  const trackerMessage = config.fullMode
    ? texts.PROGRESS_QA_EXPAND_BUILDING
    : texts.PROGRESS_QA_CONTEXT_BUILDING;

  const tracker = new ProgressTracker(
    langGraphConfig,
    `qa_${nodeName}_${state.threadId}`,
    trackerMessage,
    StatusIcon.SEARCH
  );

  const searchLabel = config.fullMode
    ? texts.PROGRESS_QA_EXPAND_SEMANTIC_SEARCH
    : texts.PROGRESS_QA_CONTEXT_SEMANTIC_SEARCH;

  const searchId = tracker.start(searchLabel, {
    repository: resolveRepositoryName(state, nodeName) || undefined,
    query: state.query,
    tokenBudget: config.tokenBudget,
    fullMode: config.fullMode,
  });

  try {
    const repoName = resolveRepositoryName(state, nodeName);
    const intent = buildIntent(state, config);

    const contextBundle = await buildQAContext(
      intent,
      state.threadId,
      repoName,
      config.fullMode,
      langGraphConfig
    );

    const confidence = contextBundle.confidence ?? config.baseConfidence;

    tracker.complete(searchId, {
      snippetsFound: contextBundle.snippets.length,
      topMatches: contextBundle.snippets.map((s) => ({
        file: s.provenance.source.file || 'unknown',
        score: s.score,
      })),
    });

    tracker.addCompleted(texts.PROGRESS_QA_CONTEXT_RANKING, {
      snippetsFiltered: contextBundle.snippets.length,
      confidenceScore: confidence,
      tokensBudget: {
        used: contextBundle.tokenStats.input,
        total: config.tokenBudget,
      },
    });

    tracker.addCompleted(texts.PROGRESS_QA_CONTEXT_PREPARED, {
      filesInContext: contextBundle.fileReferences.length,
      totalTokens: contextBundle.tokenStats.input,
      files: contextBundle.snippets.map((s) => ({
        file: s.provenance.source.file || 'unknown',
        score: s.score,
      })),
    });

    return {
      contextBundle,
      confidence,
      timestamp: Date.now(),
    };
  } catch (error) {
    console.error(`[QA Node] ${nodeName} failed:`, error);
    tracker.fail(searchId, {
      error: error instanceof Error ? error.message : String(error),
    });

    return config.fullMode
      ? { confidence: config.baseConfidence, timestamp: Date.now() }
      : { contextBundle: createEmptyContextBundle(), confidence: 0, timestamp: Date.now() };
  }
}
