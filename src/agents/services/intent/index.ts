/**
 * Intent Analysis Service
 * Analyzes user queries for intent classification with security validation
 */

import { createLLMAgent } from '../llm';
import { NODE_NAMES } from '../tracing/constants';
import { HumanMessage } from '@langchain/core/messages';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';

import type { IntentSpec } from '../../types/contracts';
import type { IntentAnalysisResult, AnalysisResponse } from './types';
import { IntentAnalysisSchema } from './types';
import { validateQuery, sanitizeQuery, checkQuerySecurity } from './security';
import { calculateBudgets } from './budgets';
import { INTENT_CONFIG } from '@/agents/config';
import { loadPrompt, buildUserPrompt } from './utils';
import { DEFAULT_CLARIFICATION_QUESTIONS, SECURITY_CONSTANTS } from './constants';

export const analyzeIntent = async (
  query: string,
  clarification?: string,
  config?: LangGraphRunnableConfig
): Promise<AnalysisResponse> => {
  try {
    const validationResult = validateQuery(query);
    if (!validationResult.isValid) {
      throw new Error(`Invalid query: ${validationResult.reason}`);
    }

    const sanitizedQuery = sanitizeQuery(query);
    const securityResult = await checkQuerySecurity(sanitizedQuery, config);
    if (securityResult.isMalicious) {
      throw new Error('Query rejected: potentially malicious intent detected');
    }

    const intentAnalysisSystemPrompt = await loadPrompt('intent.system');

    // Use structured output for guaranteed schema compliance
    const intentModel = createLLMAgent({
      model: INTENT_CONFIG.MODEL,
      temperature: INTENT_CONFIG.INTENT.TEMPERATURE,
      systemPrompt: intentAnalysisSystemPrompt,
      structuredOutput: IntentAnalysisSchema,
      nodeName: NODE_NAMES.INTENT_ANALYZER,
      traceContext: {
        traceName: 'intent-analysis',
      }
    });

    const sanitizedClarification = clarification ? sanitizeQuery(clarification) : undefined;
    const userPrompt = buildUserPrompt(sanitizedQuery, sanitizedClarification);

    let result: IntentAnalysisResult;
    try {
      // Invoke returns parsed object directly (withStructuredOutput handles JSON parsing & validation)
      // Pass config so parent span can be used
      result = await intentModel.invoke({
        messages: [new HumanMessage({ content: userPrompt })],
      }, config) as IntentAnalysisResult;
    } catch (error) {
      // Structured output can still fail (schema validation, API errors, etc.)
      const errorMsg = error instanceof Error ? error.message : String(error);
      throw new Error(
        `AI structured output failed: ${errorMsg.slice(0, SECURITY_CONSTANTS.JSON_ERROR_PREVIEW_LENGTH)}...`
      );
    }

    const needsClarification =
      result.confidence < INTENT_CONFIG.CONFIDENCE.CLARIFICATION || result.needs_clarification;

    if (needsClarification) {
      return {
        status: 'needs_clarification',
        questions: result.clarification_questions || DEFAULT_CLARIFICATION_QUESTIONS,
        intent_result: result,
      };
    }

    return { status: 'complete', result };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Intent analysis failed';
    throw new Error(`Intent analysis error: ${errorMessage}`);
  }
};

export const buildIntentSpec = (query: string, analysis: IntentAnalysisResult): IntentSpec => {
  const budgets = calculateBudgets(
    analysis.type,
    analysis.scope.breadth,
    analysis.scope.areas,
    analysis.confidence
  );

  return {
    query,
    type: analysis.type,
    scope: analysis.scope,
    confidence: analysis.confidence,
    reasoning: analysis.reasoning,
    budgets,
    metadata: {
      needs_clarification: analysis.needs_clarification,
      clarification_questions: analysis.clarification_questions,
      original_query: query,
      can_use_fast_path:
        analysis.confidence > INTENT_CONFIG.CONFIDENCE.FAST_PATH &&
        analysis.scope.breadth === 'narrow',
    },
  };
};
