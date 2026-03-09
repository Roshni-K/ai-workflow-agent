/**
 * Intent Analyzer Node
 * Production-ready implementation with single-execution retry logic
 */

import { Command, END } from '@langchain/langgraph';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { analyzeIntent, buildIntentSpec } from '../../services/intent/index';
import { INTENT_CONFIG } from '@/agents/config';
import {
  CODING_INTENT_TYPES,
  FALLBACK_CLARIFICATION_QUESTIONS,
} from '../../services/intent/constants';
import { requestClarification, routeTo } from '../../utils/graph-utils';
import type {
  IntentAnalyzerState,
  AnalysisResponse,
  IntentAnalysisResult,
} from '../../services/intent/types';
import type { IntentSpec } from '../../types/contracts';
import { parseMemoryCommand, parseForgetCommand } from '../../services/memory/commands/memory-command-parser';
import { handleMemoryCommand } from '../../services/memory/commands/handle-memory-command';
import { handleForgetCommand } from '../../services/memory/commands/handle-forget-command';

const MAX_CLARIFICATION_ATTEMPTS = INTENT_CONFIG.INTENT.MAX_RETRIES;

/**
 * Checks if analysis result requires clarification
 */
function needsClarification(analysis: AnalysisResponse): boolean {
  return analysis.status === 'needs_clarification';
}

/**
 * Routes to appropriate subgraph based on intent type
 * Repository selection is REQUIRED for all operations (both QA and Coding)
 *
 * Why mandatory?
 * - QA: Better search accuracy when scoped to specific repo context
 * - Coding: Cannot modify files without knowing which repo to target
 */
function routeToSubgraph(intentType: string, state: IntentAnalyzerState): Command {
  // Repository selection is mandatory for all operations
  if (!state.selectedRepo) {
    throw new Error(
      'Repository selection is required. ' +
      'Please select a repository from the dropdown in the header before submitting your query.'
    );
  }

  const isCodingIntent = (CODING_INTENT_TYPES as readonly string[]).includes(intentType);
  const targetSubgraph = isCodingIntent ? 'coding' : 'qa';

  return routeTo(targetSubgraph, state);
}

/**
 * Creates intent specification with proper metadata
 */
function createIntentSpec(
  query: string,
  analysisResult: IntentAnalysisResult,
  wasClarified: boolean
): IntentSpec {
  const intentSpec = buildIntentSpec(query, analysisResult);
  
  if (intentSpec.metadata) {
    intentSpec.metadata.was_clarified = wasClarified;
    intentSpec.metadata.processing_timestamp = new Date().toISOString();
  }
  
  return intentSpec;
}

/**
 * Intent Analyzer Node - handles clarification retries
 */
export const intentAnalyzerNode = async (
  state: IntentAnalyzerState,
  config?: LangGraphRunnableConfig
): Promise<Command> => {
  // Check for explicit memory command before LLM classification
  const memoryCmd = parseMemoryCommand(state.query);
  if (memoryCmd) {
    const confirmation = await handleMemoryCommand(memoryCmd, {
      selectedRepo: state.selectedRepo ?? undefined,
      orgId: 'default',
    });
    return new Command({
      goto: END,
      update: {
        result: {
          answer: confirmation,
          citations: [],
          confidence: 1.0,
          sources: [],
        },
      },
    });
  }

  // Check for forget/decay commands
  const forgetCmd = parseForgetCommand(state.query);
  if (forgetCmd) {
    const result = await handleForgetCommand(forgetCmd);
    return new Command({
      goto: END,
      update: {
        result: {
          answer: result,
          citations: [],
          confidence: 1.0,
          sources: [],
        },
      },
    });
  }

  // Repository selection validation happens in routeToSubgraph() after intent classification

  let currentQuery = state.query;
  let wasClarified = false;

  for (let attempt = 0; attempt < MAX_CLARIFICATION_ATTEMPTS; attempt++) {
    const analysis = await analyzeIntent(currentQuery, undefined, config);

    // If intent is clear, proceed with routing
    if (!needsClarification(analysis)) {
      const result = analysis.status === 'complete' ? analysis.result : analysis.intent_result;
      const intentSpec = createIntentSpec(currentQuery, result, wasClarified);
      const updatedState = {
        ...state,
        query: currentQuery,
        intent_spec: intentSpec,
      };
      return routeToSubgraph(intentSpec.type, updatedState);
    }

    // Intent needs clarification
    const isLastAttempt = attempt === MAX_CLARIFICATION_ATTEMPTS - 1;
    
    if (isLastAttempt) {
      // Max attempts reached - proceed with best effort
      console.warn(
        `Intent analysis: Max clarification attempts (${MAX_CLARIFICATION_ATTEMPTS}) reached. Proceeding with best-effort analysis.`
      );

      const result =
        analysis.status === 'needs_clarification' ? analysis.intent_result : analysis.result;
      const intentSpec = createIntentSpec(currentQuery, result, wasClarified);
      const updatedState = {
        ...state,
        query: currentQuery,
        intent_spec: intentSpec,
      };
      return routeToSubgraph(intentSpec.type, updatedState);
    }

    // Request clarification from user with specific questions
    const clarificationData = {
      instruction: 'Your query needs clarification. Please provide more specific details:',
      originalQuery: currentQuery,
      questions:
        analysis.status === 'needs_clarification'
          ? analysis.questions || []
          : FALLBACK_CLARIFICATION_QUESTIONS,
      interruptReason: 'router:intentClarification',
    };

    const clarificationResponse = requestClarification<string>(clarificationData);
    currentQuery = clarificationResponse.trim();
    wasClarified = true;

    // Validate clarification input
    if (!currentQuery) {
      throw new Error('Invalid clarification: empty response received');
    }
  }

  // This should never be reached due to loop logic, but included for type safety
  throw new Error('Intent analysis: Unexpected end of clarification loop');
};