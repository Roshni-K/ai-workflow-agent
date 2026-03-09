/**
 * Constants for Intent Analysis Service
 */

export const DEFAULT_CLARIFICATION_QUESTIONS = [
  'What specific task do you want to accomplish?',
  'Are you looking for information or code changes?',
  'Which technology or component are you working with?',
];

export const FALLBACK_CLARIFICATION_QUESTIONS = [
  'Could you provide more specific details about what you need help with?',
  'What specific task or problem are you trying to solve?',
];

// Budget calculation constants
export const BUDGET_THRESHOLDS = {
  BROAD_SCOPE_AREAS: 3,
  BROAD_MULTIPLIER: 1.5,
  NARROW_MULTIPLIER: 1.0,
  LOW_CONFIDENCE_THRESHOLD: 0.6,
  HIGH_CONFIDENCE_THRESHOLD: 0.8,
  LOW_CONFIDENCE_MULTIPLIER: 1.3,
  HIGH_CONFIDENCE_MULTIPLIER: 0.9,
  NORMAL_CONFIDENCE_MULTIPLIER: 1.0,
} as const;

// Base resource budgets for different intent types
export const BASE_BUDGETS = {
  INFO: { tokens: 4000, latency_ms: 8000 },
  EXPLAIN: { tokens: 6000, latency_ms: 12000 },
  DOCUMENTATION: { tokens: 8000, latency_ms: 15000 },
  REVIEW: { tokens: 10000, latency_ms: 20000 },
  CODE_CHANGE: { tokens: 16000, latency_ms: 60000 },
  DEBUG: { tokens: 12000, latency_ms: 45000 },
  REFACTOR: { tokens: 20000, latency_ms: 90000 },
  TEST: { tokens: 14000, latency_ms: 30000 },
} as const;

// Security constants
export const SECURITY_CONSTANTS = {
  AI_RESPONSE_DELIMITER: ': ',
  AI_RESPONSE_PARTS: 2,
  JSON_ERROR_PREVIEW_LENGTH: 100,
} as const;

// Intent routing constants
export const CODING_INTENT_TYPES = ['CODE_CHANGE', 'DEBUG', 'REFACTOR', 'TEST'] as const;

export const MAX_CODEGEN_RETRIES = 2;
