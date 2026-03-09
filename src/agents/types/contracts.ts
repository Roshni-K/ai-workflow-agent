/**
 * Core Type Contracts from L2 Architecture
 *
 * These types are extracted from the architecture PDF and define
 * the contracts between services and graph nodes.
 */

// ============ Intent Types ============

export type IntentType =
  | 'INFO'
  | 'CODE_CHANGE'
  | 'EXPLAIN'
  | 'DEBUG'
  | 'REFACTOR'
  | 'TEST'
  | 'DOCUMENTATION'
  | 'REVIEW';

export type IntentSpec = {
  type: IntentType;
  query: string;
  scope: {
    areas: string[]; // ['packages/mithril-ssr', 'renderer']
    breadth: 'narrow' | 'broad';
  };
  budgets: {
    tokens: number; // 2000 for INFO, 8000 for CODE_CHANGE
    latency_ms: number; // 5000 for INFO, 120000 for CODE_CHANGE
  };
  confidence: number; // 0..1
  reasoning?: string;
  clarification?: {
    needed: boolean;
    questions: string[];
    reason?: string; // Why clarification is needed
    human_response?: string; // Response from HITL
  };
  metadata?: Record<string, unknown>;
};

// ============ Context Types ============

export type ContextBundle = {
  promptText: string; // Actual text sent to LLM
  iteration: number; // 0 = initial, N = retry
  snippets: RankedSnippet[]; // Code chunks with scores
  provenance: Provenance[]; // Source metadata
  fileReferences: string[]; // Paths to research.md, plan.md, etc.
  tokenStats: {
    input: number;
    output: number;
    total: number;
  };
  confidence?: number; // For fast path decisions
};

export type RankedSnippet = {
  id: string;
  content: string;
  score: number; // Combined ranking score (0..1)
  trust: number; // Source reliability (0..1)
  rank: number; // Position in ranking
  provenance: Provenance;
};

export type Provenance = {
  id: string;
  source: {
    type: 'repo_file' | 'doc' | 'research' | 'plan';
    file?: string;
    line_range?: [number, number];
    commit?: string;
  };
  retriever: 'symbol' | 'grep' | 'embedding' | 'llm_summary' | 'ltm_recall' | 'ltm_pattern';
  retrieved_at: string;
  content_hash: string;
};

// ============ Planning Types ============

export type ResearchDoc = {
  content: string; // Research content/summary
  createdAt: string;
};

export type ExecutionPlan = {
  path: string; // Path to plan file or identifier (e.g., 'state://plan')
  steps: PlanStep[];
  currentStepIndex: number;
  memoriesApplied?: string[]; // Memory items (guardrails, facts, patterns, etc.) considered during planning
};

export type PlanStep = {
  description: string;
  objective: string;
  query: string; // For retrieval
  filesToModify: string[]; // Existing files to modify
  filesToAdd: string[]; // New files to create
  filesToDelete: string[]; // Files to delete
  successCriteria: string[];
  constraints?: Record<string, unknown>;
};

// ============ Code Generation Types ============

export type Patch = {
  files: PatchFile[];
  diff: string; // Git diff format
  explanation: string;
};

export type PatchFile = {
  path: string;
  action: 'create' | 'update' | 'delete';
  content: string | null; // null for deletions
};

/**
 * File type for categorizing different kinds of code files
 */
export type FileType = 'source' | 'test' | 'config' | 'documentation';

/**
 * Supported programming languages
 */
export type SupportedLanguage =
  | 'typescript'
  | 'javascript'
  | 'css'
  | 'svelte'
  | 'html'
  | 'json'
  | 'markdown';

/**
 * Dependency mapping type for tracking file relationships
 */
export type PatchDependencyMap = Record<string, string[]>;

/**
 * Pull Request draft structure
 */
export interface PRDraft {
  title: string;
  description: string;
  url?: string;
  branch: string;
  status?: 'draft' | 'open' | 'merged' | 'closed';
  labels?: string[];
  reviewers?: string[];
  assignees?: string[];
  draft?: boolean;
  patch: Patch;
}

// ============ Validation Types ============

export type ValidationResult = {
  passed: boolean;
  score: number;
  errors: ValidationError[];
  warnings: ValidationError[];
  report: string;
  recommendations?: string[];
};

export type ValidationError = {
  code: string;
  message: string;
  severity: 'error' | 'warning' | 'info' | 'critical';
  file?: string;
  line?: number;
  column?: number;
  data?: Record<string, unknown>;
  fixable?: boolean;
};

/**
 * Error history entry with proper typing
 */
export interface ErrorHistoryEntry {
  type?: string;
  step?: number;
  timestamp?: string | Date;
  feedback?: string;
  errors?: Array<{ message: string; code: string; severity: string }>;
}

// ============ Citation Types ============

export type Citation = {
  text: string;
  source: string;
  url?: string;
  lineRange?: [number, number];
};

// ============ Memory Types ============

export type LTMEntry = {
  id: string;
  type: 'pattern' | 'solution' | 'correction' | 'pitfall';
  content: string;
  embedding: number[];
  metadata: {
    intentType: IntentType;
    scope: string[];
    successCount: number;
    lastUsed: string;
    approvedBy?: string; // HITL approval
    tags: string[];
  };
  provenance: Provenance[];
  createdAt: string;
  updatedAt: string;
};

// ============ LLM Types ============

export type LLMMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

export type LLMResponse = {
  content: string;
  usage?: {
    input_tokens: number;
    output_tokens: number;
  };
};

// ============ Base Message (for LangGraph) ============

export type BaseMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
  timestamp: Date;
};

// ============ Graph Result Types ============

export type QAResult = {
  answer: string;
  citations: Citation[];
  confidence: number;
  sources: RankedSnippet[];
};

export type CodingResult = {
  success: boolean;
  pr?: PRDraft;
  summary: string;
  filesModified: string[];
  validationResult?: ValidationResult;
};

// ============ Graph Execution Types ============

export type GraphResult<TState = Record<string, unknown>> = TState & {
  __interrupt__?: Array<{
    id: string;
    value: {
      instruction: string;
      data: Record<string, unknown>;
      options?: string[];
    };
  }>;
};

export type StreamUpdate = {
  [key: string]: unknown;
};

export type NodeOutputs = {
  [nodeName: string]: {
    content?: string;
    output?: string;
    result?: string;
    messages?: BaseMessage[];
    [key: string]: unknown;
  };
};

// ============ Code Snippet Types ============

// Simple code snippet (for utility functions)
export type CodeSnippet = {
  file: string;
  line: number;
  content: string;
  relevance?: number;
};

// ============ AST Types ============

export type ASTNode = {
  type: string;
  name: string;
  range: [number, number];
  children: ASTNode[];
};
