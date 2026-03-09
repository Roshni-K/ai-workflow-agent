/**
 * Node Tracing Configuration
 *
 * Centralized configuration for automatic node-level tracing.
 * Maps node names to span names and metadata extraction functions.
 */

import type { CodingStateType } from '@/agents/graphs/coding/state';
import type { QAStateType } from '@/agents/graphs/qa/state';
import type { NodeTracingConfig } from '../types';
import { NODE_NAMES, SPAN_NAMES } from '../constants';
import { CODING_CONFIG, INTENT_CONFIG, LTM_CONFIG, MODELS } from '@/agents/config';

export const NODE_TRACING_CONFIG: Record<string, NodeTracingConfig> = {
  // Coding graph nodes
  [NODE_NAMES.RESEARCH_CODE]: {
    spanName: SPAN_NAMES.RESEARCH,
    baseMetadata: { 
      model: CODING_CONFIG.RESEARCH.MODEL,
    },
    getMetadata: ((state: unknown) => {
      const s = state as CodingStateType;
      return {
        intentType: s.intent_spec?.type,
        hasPlanFeedback: !!s.planFeedback,
        hasExistingPlan: !!s.plan,
        planRetryCount: s.planRetryCount || 0,
        validationRetryCount: s.validationRetryCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
    // LLM span configuration
    llmSpanName: SPAN_NAMES.CODEBASE_RESEARCH,
    getLLMMetadata: ((state: unknown) => {
      const s = state as CodingStateType;
      return {
        intentType: s.intent_spec?.type,
        hasPlanFeedback: !!s.planFeedback,
        hasExistingPlan: !!s.plan,
        planRetryCount: s.planRetryCount || 0,
        validationRetryCount: s.validationRetryCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
  },
  [NODE_NAMES.PLAN_STEPS]: {
    spanName: SPAN_NAMES.PLANNING,
    baseMetadata: { 
      model: CODING_CONFIG.PLAN.MODEL,
    },
    getMetadata: ((state: unknown) => {
      const s = state as CodingStateType;
      return {
        intentType: s.intent_spec?.type,
        hasResearch: !!s.research,
        isRetry: (s.planRetryCount || 0) > 0,
        planRetryCount: s.planRetryCount || 0,
        validationRetryCount: s.validationRetryCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
    // LLM span configuration
    llmSpanName: SPAN_NAMES.EXECUTION_PLANNING,
    getLLMMetadata: ((state: unknown) => {
      const s = state as CodingStateType;
      return {
        intentType: s.intent_spec?.type,
        hasResearch: !!s.research,
        isRetry: (s.planRetryCount || 0) > 0,
        planRetryCount: s.planRetryCount || 0,
        validationRetryCount: s.validationRetryCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
    // Extract plan generation metadata from LLM result
    getLLMResultMetadata: ((result: unknown, state?: unknown) => {
      const metadata: Record<string, unknown> = {};
      
      // Extract plan step count from result
      if (result && typeof result === 'object') {
        const resultObj = result as { steps?: unknown[] };
        if (resultObj.steps && Array.isArray(resultObj.steps)) {
          metadata.planStepCount = resultObj.steps.length;
        }
      }
      
      // Get plan retry count and feedback from state
      if (state && typeof state === 'object') {
        const stateObj = state as CodingStateType;
        
        if (stateObj.planRetryCount !== undefined) {
          metadata.planRetryCount = stateObj.planRetryCount;
          metadata.planAttemptNumber = stateObj.planRetryCount + 1;
        }

        if (stateObj.planFeedback) {
          metadata.hasPlanFeedback = true;
          metadata.isRetry = true;
          metadata.planFeedbackPreview = String(stateObj.planFeedback);
        } else {
          metadata.hasPlanFeedback = false;
          metadata.isRetry = false;
        }
      }
      
      return metadata;
    }) as (result: unknown, state?: unknown, nodeName?: string) => Record<string, unknown>,
  },
  [NODE_NAMES.BUILD_CONTEXT]: {
    spanName: SPAN_NAMES.BUILD_IMPLEMENTATION_CONTEXT,
    getMetadata: ((state: unknown) => {
      const s = state as CodingStateType;
      return {
        currentStep: (s.currentStepIndex || 0) + 1,
        totalSteps: s.plan?.steps?.length || 0,
        planRetryCount: s.planRetryCount || 0,
        validationRetryCount: s.validationRetryCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
  },
  [NODE_NAMES.GENERATE_CODE]: {
    spanName: SPAN_NAMES.CODE_GENERATION,
    baseMetadata: { 
      model: CODING_CONFIG.CODE_GENERATION.MODEL,
    },
    getMetadata: ((state: unknown) => {
      const s = state as CodingStateType;
      const currentStep = s.plan?.steps[s.currentStepIndex || 0];
      return {
        currentStep: (s.currentStepIndex || 0) + 1,
        totalSteps: s.plan?.steps?.length || 0,
        filesToModify: currentStep?.filesToModify?.length || 0,
        filesToAdd: currentStep?.filesToAdd?.length || 0,
        filesToDelete: currentStep?.filesToDelete?.length || 0,
        planRetryCount: s.planRetryCount || 0,
        validationRetryCount: s.validationRetryCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
    // LLM span configuration
    llmSpanName: SPAN_NAMES.CODE_GENERATION,
    getLLMMetadata: ((state: unknown) => {
      const s = state as CodingStateType;
      const currentStep = s.plan?.steps[s.currentStepIndex || 0];
      return {
        filesToModify: currentStep?.filesToModify?.length || 0,
        filesToAdd: currentStep?.filesToAdd?.length || 0,
        filesToDelete: currentStep?.filesToDelete?.length || 0,
        currentStep: (s.currentStepIndex || 0) + 1,
        totalSteps: s.plan?.steps?.length || 0,
        planRetryCount: s.planRetryCount || 0,
        validationRetryCount: s.validationRetryCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
  },
  [NODE_NAMES.APPLY_PATCH]: {
    spanName: SPAN_NAMES.APPLY_PATCH,
    getMetadata: ((state: unknown) => {
      const s = state as CodingStateType;
      return {
        filesCount: s.currentPatch?.files?.length || 0,
        planRetryCount: s.planRetryCount || 0,
        validationRetryCount: s.validationRetryCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
  },
  [NODE_NAMES.SHOW_SANDBOX_CHANGES]: {
    spanName: SPAN_NAMES.SHOW_SANDBOX_CHANGES,
    getMetadata: ((state: unknown) => {
      const s = state as CodingStateType;
      return {
        currentStep: (s.currentStepIndex || 0) + 1,
        totalSteps: s.plan?.steps?.length || 0,
        planRetryCount: s.planRetryCount || 0,
        validationRetryCount: s.validationRetryCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
  },
  [NODE_NAMES.VALIDATE]: {
    spanName: SPAN_NAMES.CODE_VALIDATION,
    baseMetadata: { 
      model: CODING_CONFIG.VALIDATION.MODEL,
    },
    getMetadata: ((state: unknown) => {
      const s = state as CodingStateType;
      return {
        planRetryCount: s.planRetryCount || 0,
        validationRetryCount: s.validationRetryCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
    // LLM span configuration
    llmSpanName: SPAN_NAMES.VALIDATION_LLM_ANALYSIS,
    getLLMMetadata: ((state: unknown) => {
      const s = state as CodingStateType;
      return {
        planRetryCount: s.planRetryCount || 0,
        validationRetryCount: s.validationRetryCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
    // Extract validation results from node output
    getResultMetadata: ((result: unknown) => {
      const resultObj = result as Record<string, unknown>;
      
      if (!resultObj?.validationResult) {
        return {};
      }
      
      const validationResult = resultObj.validationResult as { 
        passed?: boolean; 
        score?: number;
      };
      
      const metadata: Record<string, unknown> = {
        validationPassed: validationResult.passed ?? false,
        validationFinalScore: validationResult.score ?? 0, // Final composite score
      };
        
      return metadata;
    }) as (result: unknown) => Record<string, unknown>,
    // Extract validation generation metadata from LLM result
    getLLMResultMetadata: ((result: unknown, state?: unknown) => {
      const metadata: Record<string, unknown> = {};
      
      if (!result || typeof result !== 'object') {
        return metadata;
      }
      
      const resultObj = result as Record<string, unknown>;
      
      // Extract validation score
      if ('score' in resultObj && typeof resultObj.score === 'number') {
        metadata.validationScore = resultObj.score;
      }
      
      // Extract analysis (detailed narrative explaining the evaluation rationale)
      if ('analysis' in resultObj && resultObj.analysis) {
        metadata.validationAnalysis = String(resultObj.analysis);
      }

      // Get validation retry count from state
      if (state && typeof state === 'object') {
        const stateObj = state as CodingStateType;
        if (stateObj.validationRetryCount !== undefined) {
          metadata.validationRetryCount = stateObj.validationRetryCount;
        }
        if (stateObj.planRetryCount !== undefined) {
          metadata.planRetryCount = stateObj.planRetryCount;
        }
      }
      
      return metadata;
    }) as (result: unknown, state?: unknown, nodeName?: string) => Record<string, unknown>,
  },
  [NODE_NAMES.UPDATE_ERRORS]: {
    spanName: SPAN_NAMES.UPDATE_CONTEXT_WITH_ERRORS,
    getMetadata: ((state: unknown) => {
      const s = state as CodingStateType;
      return {
        planRetryCount: s.planRetryCount || 0,
        validationRetryCount: s.validationRetryCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
  },
  [NODE_NAMES.UPDATE_TODO]: {
    spanName: SPAN_NAMES.UPDATE_TODO,
    getMetadata: ((state: unknown) => {
      const s = state as CodingStateType;
      return {
        currentStep: (s.currentStepIndex || 0) + 1,
        totalSteps: s.plan?.steps?.length || 0,
        planRetryCount: s.planRetryCount || 0,
        validationRetryCount: s.validationRetryCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
  },
  [NODE_NAMES.MANUAL_APPROVAL]: {
    spanName: SPAN_NAMES.MANUAL_APPROVAL,
    getMetadata: ((state: unknown) => {
      const s = state as CodingStateType;
      return {
        planRetryCount: s.planRetryCount || 0,
        validationRetryCount: s.validationRetryCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
  },
  [NODE_NAMES.HITL]: {
    spanName: SPAN_NAMES.HITL,
    getMetadata: ((state: unknown) => {
      const s = state as CodingStateType;
      return {
        planRetryCount: s.planRetryCount || 0,
        validationRetryCount: s.validationRetryCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
  },
  [NODE_NAMES.SHIP]: {
    spanName: SPAN_NAMES.SHIP,
    baseMetadata: { 
      model: CODING_CONFIG.SHIP.MODEL,
    },
    getMetadata: ((state: unknown) => {
      const s = state as CodingStateType;
      return {
        planRetryCount: s.planRetryCount || 0,
        validationRetryCount: s.validationRetryCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
    // LLM span configuration
    llmSpanName: SPAN_NAMES.PR_TITLE_GENERATION,
    getLLMMetadata: ((state: unknown) => {
      const s = state as CodingStateType;
      return {
        hasPlan: !!s.plan,
        planSteps: s.plan?.steps?.length || 0,
        planRetryCount: s.planRetryCount || 0,
        validationRetryCount: s.validationRetryCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
    // Extract PR generation results from node output
    getResultMetadata: ((result: unknown) => {
      const resultObj = result as Record<string, unknown>;
      
      const metadata: Record<string, unknown> = {};
      
      // Check if PR was generated (successfully created or reused)
      if (resultObj.prDraft) {
        const prDraft = resultObj.prDraft as { url?: string; title?: string; branch?: string };
        metadata.prGenerated = true;
        metadata.prUrl = prDraft.url;
        metadata.prTitle = prDraft.title;
        metadata.prBranch = prDraft.branch;
      } else {
        metadata.prGenerated = false;
      }
      
      // Track ship status
      if (resultObj.shipStatus) {
        metadata.shipStatus = resultObj.shipStatus;
        metadata.prGenerationSuccess = resultObj.shipStatus === 'success';
      }
      
      // Check if PR was reused (from previous execution)
      if (resultObj.shipMessage) {
        const message = String(resultObj.shipMessage);
        metadata.prReused = message.includes('already created') || message.includes('existing PR');
      }
      
      return metadata;
    }) as (result: unknown) => Record<string, unknown>,
  },
  [NODE_NAMES.STORE_MEMORY]: {
    spanName: SPAN_NAMES.STORE_MEMORY,
    getMetadata: ((state: unknown) => {
      const s = state as CodingStateType;
      return {
        planRetryCount: s.planRetryCount || 0,
        validationRetryCount: s.validationRetryCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
  },

  // ============================================================
  // QA graph nodes
  // ============================================================

  [NODE_NAMES.QA_BUILD_CONTEXT]: {
    spanName: SPAN_NAMES.QA_BUILD_CONTEXT,
    getMetadata: ((state: unknown) => {
      const s = state as QAStateType;
      return {
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
  },
  [NODE_NAMES.QA_EXPAND_CONTEXT]: {
    spanName: SPAN_NAMES.QA_EXPAND_CONTEXT,
    getMetadata: ((state: unknown) => {
      const s = state as QAStateType;
      return {
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
  },
  [NODE_NAMES.QA_GENERATE_ANSWER]: {
    spanName: SPAN_NAMES.QA_GENERATE_ANSWER,
    getMetadata: ((state: unknown) => {
      const s = state as QAStateType;
      return {
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
  },
  [NODE_NAMES.QA_ADD_CITATIONS]: {
    spanName: SPAN_NAMES.QA_ADD_CITATIONS,
    getMetadata: ((state: unknown) => {
      const s = state as QAStateType;
      return {
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
  },
  [NODE_NAMES.QA_FORMAT_RESULT]: {
    spanName: SPAN_NAMES.QA_FORMAT_RESULT,
    getMetadata: ((state: unknown) => {
      const s = state as QAStateType;
      return {
        confidence: s.confidence || 0,
        hasCitedAnswer: !!s.citedAnswer,
        citationCount: s.contextBundle?.snippets?.length || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
    getResultMetadata: ((result: unknown) => {
      const r = result as { result?: { citations?: unknown[]; confidence?: number } };
      return {
        outputCitationCount: r?.result?.citations?.length || 0,
        outputConfidence: r?.result?.confidence || 0,
      };
    }) as (result: unknown) => Record<string, unknown>,
  },
  [NODE_NAMES.QA_SAVE_TO_MEMORY]: {
    spanName: SPAN_NAMES.QA_SAVE_TO_MEMORY,
    getMetadata: ((state: unknown) => {
      const s = state as QAStateType;
      return {
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }) as (state: unknown) => Record<string, unknown>,
  },

  // ============================================================
  // Router nodes
  // ============================================================

  [NODE_NAMES.INTENT_ANALYZER]: {
    spanName: SPAN_NAMES.INTENT_ANALYSIS,
    baseMetadata: {
      model: INTENT_CONFIG.MODEL,
    },
    getMetadata: (state: unknown) => {
      // Extract from state if available
      const s = state as { threadId?: string; query?: string };
      return {
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    },
    // LLM span configuration
    llmSpanName: SPAN_NAMES.INTENT_ANALYSIS,
    getLLMMetadata: (state: unknown, nodeState?: unknown) => {
      // Extract from state if available
      const s = state as { query?: string; threadId?: string };
      const ns = nodeState as { clarification?: string } | undefined;
      return {
        hasclarification: !!ns?.clarification,
        queryLength: s.query?.length || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    }
  },

  // ============================================================
  // LTM and utility LLM calls
  // ============================================================

  [NODE_NAMES.LTM_PATTERN_EXTRACTION]: {
    spanName: SPAN_NAMES.LTM_PATTERN_EXTRACTION,
    baseMetadata: { 
      model: LTM_CONFIG.MODEL,
    },
    getMetadata: (state: unknown) => {
      const s = state as { solutionCount?: number; threadId?: string };
      return {
        solutionCount: s.solutionCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    },
    // LLM span configuration
    llmSpanName: SPAN_NAMES.LTM_PATTERN_EXTRACTION,
    getLLMMetadata: (state: unknown) => {
      const s = state as { solutionCount?: number; threadId?: string };
      return {
        solutionCount: s.solutionCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    },
  },
  [NODE_NAMES.LTM_SUMMARIZATION]: {
    spanName: SPAN_NAMES.LTM_SUMMARIZATION,
    baseMetadata: { 
      model: LTM_CONFIG.MODEL,
    },
    getMetadata: (state: unknown) => {
      const s = state as { entryType?: string; intentType?: string; threadId?: string };
      return {
        entryType: s.entryType,
        intentType: s.intentType,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    },
    // LLM span configuration
    llmSpanName: SPAN_NAMES.LTM_SUMMARIZATION,
    getLLMMetadata: (state: unknown) => {
      const s = state as { entryType?: string; threadId?: string };
      return {
        entryType: s.entryType,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    },
  },
  [NODE_NAMES.CONTEXT_SUMMARIZATION]: {
    spanName: SPAN_NAMES.CONTEXT_SUMMARIZATION,
    baseMetadata: { 
      model: process.env.LLM_MODEL || MODELS.PRIMARY,
    },
    getMetadata: (state: unknown) => {
      const s = state as { snippetCount?: number; targetTokens?: number; threadId?: string };
      return {
        snippetCount: s.snippetCount || 0,
        targetTokens: s.targetTokens || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    },
    // LLM span configuration
    llmSpanName: SPAN_NAMES.CONTEXT_SUMMARIZATION,
    getLLMMetadata: (state: unknown) => {
      const s = state as { snippetCount?: number; threadId?: string };
      return {
        snippetCount: s.snippetCount || 0,
        sessionId: s.threadId || `session-${Date.now()}`,
      };
    },
  },
};

