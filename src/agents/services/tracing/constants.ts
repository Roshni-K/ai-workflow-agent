export const PREFIXES = {
  TRACE: 'trace:',
  NODE: 'node:',
  LLM: 'llm:',
  TOOL: 'tool:',
  SPAN: 'span:',
} as const;

// ============================================================================
// SPAN TYPES (for consistency across all wrappers)
// ============================================================================

export const SPAN_TYPES = {
  NODE: 'node',
  LLM: 'llm',
  TOOL: 'tool',
  SPAN: 'span',
} as const;

export type SpanType = typeof SPAN_TYPES[keyof typeof SPAN_TYPES];

// ============================================================================
// TRACE NAMES
// ============================================================================

export const TRACE_NAMES = {
  CHAT_SESSION_START: 'chat-session-start',
  CHAT_SESSION_RESUMED: 'chat-session-resumed',
} as const;

/**
 * Build a resume trace name that encodes which node was interrupted.
 * e.g. "chat-session-resumed:planApproval", "chat-session-resumed:manualApproval"
 * Makes it easy to filter resume traces by interrupt type in the dashboard.
 */
export function createResumeTraceName(interruptedNode: string): string {
  return `${TRACE_NAMES.CHAT_SESSION_RESUMED}:${interruptedNode}`;
}

// ============================================================================
// SPAN NAMES
// ============================================================================

export const SPAN_NAMES = {
  // Node spans
  RESEARCH: 'research',
  PLANNING: 'planning',
  BUILD_IMPLEMENTATION_CONTEXT: 'build-implementation-context',
  CODE_GENERATION: 'code-generation',
  APPLY_PATCH: 'apply-patch',
  SHOW_SANDBOX_CHANGES: 'show-sandbox-changes',
  CODE_VALIDATION: 'code-validation',
  UPDATE_CONTEXT_WITH_ERRORS: 'update-context-with-errors',
  UPDATE_TODO: 'update-todo',
  MANUAL_APPROVAL: 'manual-approval',
  HITL: 'hitl',
  SHIP: 'ship',
  STORE_MEMORY: 'store-memory',
  
  // QA spans
  QA_BUILD_CONTEXT: 'qa-build-context',
  QA_EXPAND_CONTEXT: 'qa-expand-context',
  QA_GENERATE_ANSWER: 'qa-generate-answer',
  QA_ADD_CITATIONS: 'qa-add-citations',
  QA_FORMAT_RESULT: 'qa-format-result',
  QA_SAVE_TO_MEMORY: 'qa-save-to-memory',
  
  // Router spans
  INTENT_ANALYSIS: 'intent-analysis',
  
  // LLM spans
  CODEBASE_RESEARCH: 'codebase-research',
  EXECUTION_PLANNING: 'execution-planning',
  VALIDATION_LLM_ANALYSIS: 'validation-llm-analysis',
  PR_TITLE_GENERATION: 'pr-title-generation',
  LTM_PATTERN_EXTRACTION: 'ltm-pattern-extraction',
  LTM_SUMMARIZATION: 'ltm-summarization',
  CONTEXT_SUMMARIZATION: 'context-summarization',
  
  // Fallback/default spans
  LLM_INVOKE: 'llm-invoke',
  
  // Validation/Sandbox spans
  NPM_INSTALL: 'NPM INSTALL',
  NPM_LINT: 'NPM LINT',
  NPM_BUILD: 'NPM BUILD',
  NPM_TEST: 'NPM TEST',
  VALIDATION_COMMAND_PREFIX: 'validation-command-',
  
  // Vertex AI spans (prefix)
  VERTEX_PREFIX: 'vertex-',
} as const;

// ============================================================================
// NODE NAMES
// ============================================================================

export const NODE_NAMES = {
  RESEARCH_CODE: 'researchCode',
  PLAN_STEPS: 'planSteps',
  BUILD_CONTEXT: 'buildContext',
  GENERATE_CODE: 'generateCode',
  APPLY_PATCH: 'applyPatch',
  SHOW_SANDBOX_CHANGES: 'showSandboxChanges',
  VALIDATE: 'validate',
  UPDATE_ERRORS: 'updateErrors',
  UPDATE_TODO: 'updateTodo',
  MANUAL_APPROVAL: 'manualApproval',
  HITL: 'hitl',
  SHIP: 'ship',
  STORE_MEMORY: 'storeMemory',
  QA_BUILD_CONTEXT: 'qaBuildContext',
  QA_EXPAND_CONTEXT: 'expandContext',
  QA_GENERATE_ANSWER: 'generateAnswer',
  QA_ADD_CITATIONS: 'addCitations',
  QA_FORMAT_RESULT: 'formatResult',
  QA_SAVE_TO_MEMORY: 'qaSaveToMemory',
  INTENT_ANALYZER: 'intentAnalyzer',
  // LTM and utility nodes
  LTM_PATTERN_EXTRACTION: 'ltm-pattern-extraction',
  LTM_SUMMARIZATION: 'ltm-summarization',
  CONTEXT_SUMMARIZATION: 'context-summarization',
} as const;

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Create a vertex operation span name
 */
export function createVertexSpanName(operationName: string): string {
  return `${SPAN_NAMES.VERTEX_PREFIX}${operationName}`;
}

/**
 * Create a validation command span name
 */
export function createValidationCommandSpanName(command: string): string {
  return `${SPAN_NAMES.VALIDATION_COMMAND_PREFIX}${command.split(' ')[0]}`;
}

// ============================================================================
// SIMPLE FORMATTING FUNCTION
// ============================================================================

/**
 * Format name with appropriate prefix based on type
 */
export function formatName(name: string, type: keyof typeof PREFIXES): string {
  const prefix = PREFIXES[type];
  return name.startsWith(prefix) ? name : `${prefix}${name}`;
}

