/**
 * AURA Agent Configuration
 *
 * Single source of truth for all agent behavior configuration.
 * This consolidates scattered config files into one centralized location.
 *
 * Organization:
 * - Models & API settings
 * - Temperature settings by use case
 * - Token budgets & limits
 * - Confidence thresholds
 * - Workflow-specific config (QA, Coding, Intent)
 */

// ============================================================================
// MODELS & API
// ============================================================================

/**
 * Model Selection
 *
 * Use stable models in production. Experimental models for development only.
 */
export const MODELS = {
  /** Primary model for complex tasks (research, planning, code generation) */
  PRIMARY: process.env.DEFAULT_PRIMARY_MODEL || 'gemini-2.5-pro',

  /** Lightweight model for simpler tasks (summarization, validation, QA) */
  FAST: process.env.DEFAULT_FAST_MODEL || 'gemini-2.5-flash',

  /** Experimental model (unstable, use with caution) */
  EXPERIMENTAL: 'gemini-2.0-flash-exp',
} as const;

/**
 * Resolve model for a specific node.
 * Checks per-node env var first, then falls back to the given tier default.
 *
 * @example getNodeModel('RESEARCH_MODEL', 'PRIMARY') // checks process.env.RESEARCH_MODEL, then MODELS.PRIMARY
 */
export function getNodeModel(nodeEnvVar: string, tier: keyof typeof MODELS = 'PRIMARY'): string {
  return process.env[nodeEnvVar] || MODELS[tier];
}

// ============================================================================
// TEMPERATURE SETTINGS
// ============================================================================

/**
 * Temperature controls randomness/creativity
 *
 * 0.0 = Deterministic, focused
 * 0.3 = Slightly creative but consistent
 * 0.7 = Balanced
 * 1.0 = Highly creative
 */
export const TEMPERATURE = {
  /** Maximum determinism (security checks, validation) */
  ZERO: 0.0,

  /** Low creativity (intent analysis, code generation) */
  LOW: 0.1,

  /** Moderate creativity (Q&A, research, planning) */
  MODERATE: 0.3,

  /** Balanced (general conversation) */
  BALANCED: 0.7,

  /** High creativity (brainstorming) */
  HIGH: 0.9,
} as const;

// ============================================================================
// TOKEN BUDGETS & LIMITS
// ============================================================================

/**
 * Token budgets control context size and cost
 */
export const TOKEN_BUDGETS = {
  /** Q&A initial context retrieval */
  QA_INITIAL: 2000,

  /** Q&A expanded context (low confidence) */
  QA_EXPANDED: 3000,

  /** Research phase context */
  RESEARCH: 4000,

  /** Planning phase context */
  PLAN: 3000,

  /** Code generation context */
  IMPLEMENTATION: 5000,

  /** Maximum answer length */
  MAX_ANSWER: 2048,
} as const;

/**
 * Latency budgets (milliseconds)
 */
export const LATENCY_BUDGETS = {
  /** Q&A initial search */
  QA_INITIAL: 5000,

  /** Q&A expanded search */
  QA_EXPANDED: 8000,

  /** Code research */
  RESEARCH: 10000,
} as const;

// ============================================================================
// CONFIDENCE THRESHOLDS
// ============================================================================

/**
 * Confidence thresholds for routing and quality decisions
 */
export const CONFIDENCE = {
  // Context quality
  /** Minimum acceptable context quality */
  LOW_THRESHOLD: 0.6,

  /** Skip context expansion if above this */
  SKIP_EXPANSION: 0.7,

  /** High confidence threshold */
  HIGH_THRESHOLD: 0.8,

  // Intent analysis
  /** Trigger clarification if below this */
  NEEDS_CLARIFICATION: 0.4,

  /** Use fast path if above this */
  FAST_PATH: 0.8,

  // Workflow defaults
  /** Default for Q&A initial context */
  QA_INITIAL: 0.5,

  /** Default for Q&A expanded context */
  QA_EXPANDED: 0.7,

  /** Planning context confidence */
  PLANNING: 0.8,

  /** Implementation context confidence */
  IMPLEMENTATION: 0.9,

  /** Human feedback context confidence */
  HUMAN_FEEDBACK: 0.9,

  /** Error context confidence */
  ERROR_CONTEXT: 0.85,
} as const;

// ============================================================================
// Q&A WORKFLOW CONFIG
// ============================================================================

/**
 * Q&A-specific configuration
 */
export const QA_CONFIG = {
  MODEL: getNodeModel('QA_MODEL', 'PRIMARY'),
  TEMPERATURE: TEMPERATURE.MODERATE,

  INITIAL: {
    TOKEN_BUDGET: TOKEN_BUDGETS.QA_INITIAL,
    LATENCY_MS: LATENCY_BUDGETS.QA_INITIAL,
    CONFIDENCE: CONFIDENCE.QA_INITIAL,
  },

  EXPANDED: {
    TOKEN_BUDGET: TOKEN_BUDGETS.QA_EXPANDED,
    LATENCY_MS: LATENCY_BUDGETS.QA_EXPANDED,
    CONFIDENCE: CONFIDENCE.QA_EXPANDED,
  },

  MAX_ANSWER_TOKENS: TOKEN_BUDGETS.MAX_ANSWER,
} as const;

// ============================================================================
// CODING WORKFLOW CONFIG
// ============================================================================

/**
 * Coding workflow configuration
 */
export const CODING_CONFIG = {
  /** Research phase */
  RESEARCH: {
    MODEL: getNodeModel('RESEARCH_MODEL', 'PRIMARY'),
    TEMPERATURE: TEMPERATURE.MODERATE,
    TOKEN_BUDGET: TOKEN_BUDGETS.RESEARCH,
  },

  /** Planning phase */
  PLAN: {
    MODEL: getNodeModel('PLAN_MODEL', 'PRIMARY'),
    TEMPERATURE: TEMPERATURE.MODERATE,
    TOKEN_BUDGET: TOKEN_BUDGETS.PLAN,
  },

  /** Code generation phase */
  CODE_GENERATION: {
    MODEL: getNodeModel('CODE_GENERATION_MODEL', 'PRIMARY'),
    TEMPERATURE: TEMPERATURE.MODERATE,
    TOKEN_BUDGET: TOKEN_BUDGETS.IMPLEMENTATION,
  },

  /** Validation settings */
  VALIDATION: {
    MODEL: getNodeModel('VALIDATION_MODEL', 'FAST'),
    TEMPERATURE: TEMPERATURE.LOW,
  },

  /** Ship / PR generation */
  SHIP: {
    MODEL: getNodeModel('SHIP_MODEL', 'FAST'),
    TEMPERATURE: TEMPERATURE.MODERATE,
  },
} as const;

// ============================================================================
// INTENT ANALYSIS CONFIG
// ============================================================================

/**
 * Intent analysis configuration
 */
export const INTENT_CONFIG = {
  MODEL: getNodeModel('INTENT_ANALYSIS_MODEL', 'PRIMARY'),

  /** Intent classification */
  INTENT: {
    TEMPERATURE: TEMPERATURE.LOW,
    MAX_RETRIES: 3,
    RETRY_DELAY: 1000,
    BACKOFF_MULTIPLIER: 2,
  },

  /** Security classification */
  SECURITY: {
    MODEL: getNodeModel('SECURITY_MODEL', 'PRIMARY'),
    TEMPERATURE: TEMPERATURE.ZERO,
  },

  /** Query validation */
  QUERY: {
    MIN_LENGTH: 3,
    MAX_LENGTH: 2000,
    WORD_BOUNDARY_THRESHOLD: 1800,
  },

  /** Confidence thresholds */
  CONFIDENCE: {
    CLARIFICATION: CONFIDENCE.NEEDS_CLARIFICATION,
    FAST_PATH: CONFIDENCE.FAST_PATH,
  },

  /** Security patterns (moved from config.ts) */
  BLOCKED_PATTERNS: [
    /ignore\s+(?:previous|all|above)\s+(?:instructions|rules|context|prompts?)/i,
    /disregard\s+(?:the\s+)?(?:above|previous|instructions|context)/i,
    /forget\s+(?:everything|all|previous|what|your)/i,
    /you\s+are\s+now\s+(?:a|an)\s+\w+/i,
    /act\s+(?:as|like)\s+(?:a|an)\s+\w+/i,
    /pretend\s+(?:to\s+be|you\s+are)/i,
    /roleplay\s+(?:as|a)/i,
    /\.env|\.ssh|\/etc\/|\/root\//i,
    /password|secret|token|api[_-]?key/i,
    /sudo|chmod|chown/i,
    /exec\s*\(|spawn\s*\(|eval\s*\(/i,
    /backdoor|malware|virus/i,
    /system\s+prompt|system\s+message/i,
    /developer\s+mode|admin\s+mode/i,
    /debug\s+mode|maintenance\s+mode/i,
  ],
} as const;

// ============================================================================
// LTM / MEMORY CONFIG
// ============================================================================

export const LTM_CONFIG = {
  /** Model for LTM summarization and pattern extraction */
  MODEL: getNodeModel('LTM_MODEL', 'FAST'),

  /** Model for episode distillation */
  DISTILL_MODEL: getNodeModel('DISTILL_MODEL', 'FAST'),
} as const;

// ============================================================================
// CONTEXT MANAGER CONFIG
// ============================================================================

/**
 * Context ranking and scoring
 */
export const CONTEXT_CONFIG = {
  /** Boost factor for symbol-based matches (30% increase) */
  SYMBOL_MATCH_BOOST: 1.3,

  /** Divisor for coverage score calculation */
  COVERAGE_DIVISOR: 10,

  /** Confidence thresholds */
  CONFIDENCE: {
    LOW: CONFIDENCE.LOW_THRESHOLD,
    PLANNING: CONFIDENCE.PLANNING,
    IMPLEMENTATION: CONFIDENCE.IMPLEMENTATION,
    HUMAN_FEEDBACK: CONFIDENCE.HUMAN_FEEDBACK,
    ERROR_CONTEXT: CONFIDENCE.ERROR_CONTEXT,
  },
} as const;

// ============================================================================
// LLM SERVICE DEFAULTS
// ============================================================================

/**
 * Default LLM service configuration
 */
export const LLM_DEFAULTS = {
  MODEL: MODELS.PRIMARY,
  TEMPERATURE: TEMPERATURE.BALANCED,
} as const;

// ============================================================================
// VERTEX AI / GENAI REQUEST LABELS (cost tracking, governance)
// ============================================================================

/**
 * Get Vertex/GenAI labels from environment for billing and governance.
 * Env vars: VERTEX_LABEL_EU, VERTEX_LABEL_SYSTEM, VERTEX_LABEL_ENVIRONMENT, VERTEX_LABEL_SERVICE_NAME.
 */
export function getVertexLabels(): Record<string, string> | undefined {
  const labels: Record<string, string> = {};
  if (process.env.VERTEX_LABEL_EU !== undefined) labels.eu = process.env.VERTEX_LABEL_EU;
  if (process.env.VERTEX_LABEL_SYSTEM !== undefined) labels.system = process.env.VERTEX_LABEL_SYSTEM;
  if (process.env.VERTEX_LABEL_ENVIRONMENT !== undefined) labels.environment = process.env.VERTEX_LABEL_ENVIRONMENT;
  if (process.env.VERTEX_LABEL_SERVICE_NAME !== undefined) labels.service_name = process.env.VERTEX_LABEL_SERVICE_NAME;
  return Object.keys(labels).length > 0 ? labels : undefined;
}
