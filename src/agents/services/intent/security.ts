/**
 * Security validation and input sanitization utilities for intent analysis
 * Lightweight security checks integrated into the intent analyzer pipeline
 */

import { createLLMAgent } from '../llm/index';
import { HumanMessage } from '@langchain/core/messages';
import { INTENT_CONFIG } from '@/agents/config';
import type { QueryValidationResult, SecurityCheckResult } from './types';
import { SecurityClassificationSchema, type SecurityClassificationOutput } from '@/agents/types/schemas';
import { NODE_NAMES } from '../tracing/constants';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { loadPrompt } from '@/agents/utils/prompt-loader';

interface AIClassificationResult {
  safe: boolean;
  reason: string;
}

export const validateQuery = (query: string): QueryValidationResult => {
  if (!query || typeof query !== 'string') {
    return { isValid: false, reason: 'Query must be a non-empty string' };
  }
  if (query.length < INTENT_CONFIG.QUERY.MIN_LENGTH) {
    return {
      isValid: false,
      reason: `Query too short (minimum ${INTENT_CONFIG.QUERY.MIN_LENGTH} characters)`,
    };
  }
  if (query.length > INTENT_CONFIG.QUERY.MAX_LENGTH) {
    return {
      isValid: false,
      reason: `Query too long (maximum ${INTENT_CONFIG.QUERY.MAX_LENGTH} characters)`,
    };
  }
  if (/^\s*$/.test(query)) {
    return { isValid: false, reason: 'Query cannot be empty or only whitespace' };
  }
  return { isValid: true };
};

export const sanitizeQuery = (query: string): string => {
  let sanitized = query.trim();

  // Remove control characters and non-printable characters
  sanitized = sanitized.replace(/[^\x20-\x7E\u00A0-\uFFFF]/g, '');

  // Normalize unicode to prevent unicode-based attacks
  sanitized = sanitized.normalize('NFKC');

  // Remove excessive whitespace
  sanitized = sanitized.replace(/\s+/g, ' ');

  // Remove potential script injection attempts
  sanitized = sanitized.replace(/<script[^>]*>.*?<\/script>/gi, '');
  sanitized = sanitized.replace(/javascript:/gi, '');

  // Basic HTML entity encoding
  sanitized = sanitized
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');

  // Limit length and ensure we don't cut in middle of word
  if (sanitized.length > INTENT_CONFIG.QUERY.MAX_LENGTH) {
    sanitized = sanitized.substring(0, INTENT_CONFIG.QUERY.MAX_LENGTH);
    const lastSpace = sanitized.lastIndexOf(' ');
    if (lastSpace > INTENT_CONFIG.QUERY.WORD_BOUNDARY_THRESHOLD) {
      sanitized = sanitized.substring(0, lastSpace);
    }
  }

  return sanitized;
};

// Lazy-loaded security classifier prompt
let _securityPromptCache: string | null = null;
async function getSecurityPrompt(): Promise<string> {
  if (!_securityPromptCache) {
    _securityPromptCache = await loadPrompt('security.system');
  }
  return _securityPromptCache;
}

// Lightweight security agent for AI classification
let securityAgent: ReturnType<typeof createLLMAgent> | null = null;

async function getSecurityAgent(): Promise<ReturnType<typeof createLLMAgent>> {
  console.log('Initializing security agent...');
  if (!securityAgent) {
    const securityPrompt = await getSecurityPrompt();
    securityAgent = createLLMAgent({
      model: INTENT_CONFIG.SECURITY.MODEL,
      temperature: INTENT_CONFIG.SECURITY.TEMPERATURE,
      systemPrompt: securityPrompt,
      structuredOutput: SecurityClassificationSchema,
      nodeName: NODE_NAMES.INTENT_ANALYZER,
      traceContext: {
        traceName: 'intent-security-classification',
      }
    });
  }
  return securityAgent;
}

async function classifyWithAI(
  query: string,
  config?: LangGraphRunnableConfig
): Promise<AIClassificationResult> {
  const agent = await getSecurityAgent();

  const result = await agent.invoke({
    messages: [new HumanMessage({ content: query })],
  }, config) as SecurityClassificationOutput;

  return {
    safe: result.classification === 'SAFE',
    reason: result.reason || 'AI classification',
  };
}

const checkPatternSecurity = (query: string): SecurityCheckResult | null => {
  for (const pattern of INTENT_CONFIG.BLOCKED_PATTERNS) {
    if (pattern.test(query)) {
      return {
        isMalicious: true,
        reason: 'Blocked pattern detected: potential security risk',
      };
    }
  }
  return null;
};

export const checkQuerySecurity = async (
  query: string,
  config?: LangGraphRunnableConfig
): Promise<SecurityCheckResult> => {
  // Fast pattern check first
  const patternResult = checkPatternSecurity(query);
  if (patternResult) {
    return patternResult;
  }

  // AI classification with graceful fallback
  try {
    const aiResult = await classifyWithAI(query, config);

    if (!aiResult.safe) {
      return {
        isMalicious: true,
        reason: `AI classification: ${aiResult.reason}`,
      };
    }

    return { isMalicious: false };
  } catch (error: unknown) {
    console.error('AI classification failed:', error);

    return {
      isMalicious: true,
      reason: 'AI classification failed - blocking for safety',
    };
  }
};
