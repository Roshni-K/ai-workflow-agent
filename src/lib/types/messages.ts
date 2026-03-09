/**
 * Centralized Message Types Schema
 *
 * This module defines all message-related types used throughout the AURA application.
 * All chat, notification, and communication types should be defined here.
 *
 * For type guards and factory functions, see @/lib/helpers/message
 */

// ============================================================================
// Chat Message Types
// ============================================================================

/**
 * Message role - who sent the message
 * Note: 'system' role is used in backend LLM contracts but not in UI chat
 */
export type MessageRole = 'user' | 'assistant';

/**
 * Message status for tracking delivery/processing
 */
export type MessageStatus = 'pending' | 'sent' | 'delivered' | 'error';

/**
 * Base message interface
 */
export interface Message {
  id: string;
  role: MessageRole;
  content: string;
  timestamp: Date;
  status?: MessageStatus;
  prData?: PRData;
  metadata?: MessageMetadata;
  /** Structured status items for workflow progress display */
  statusItems?: StatusItem[];
  /** Sandbox diff data for code changes review */
  sandboxDiff?: {
    changes: FileDiff[];
    modifiedCount: number;
    totalCount: number;
  };
  /** Indicates this is a Q&A answer that should be rendered in QAAnswerCard */
  isQAAnswer?: boolean;
  /** GitHub repository URL for making file paths clickable */
  repoUrl?: string | null;
}

/**
 * Additional metadata that can be attached to messages
 */
export interface MessageMetadata {
  /** Source of the message (e.g., 'user', 'qa-graph', 'coding-graph') */
  source?: string;
  /** Thread or conversation ID */
  threadId?: string;
  /** Any custom data */
  [key: string]: unknown;
}

// ============================================================================
// Pull Request Types
// ============================================================================

/**
 * PR creation status
 */
export type PRStatus = 'success' | 'error';

/**
 * Pull request data attached to messages
 */
export interface PRData {
  title: string;
  url: string;
  description?: string;
  status: PRStatus;
  message?: string;
  /** PR number */
  number?: number;
  /** Repository name */
  repository?: string;
  /** Branch names */
  branches?: {
    head: string;
    base: string;
  };
}

// ============================================================================
// Interrupt / Human-in-the-Loop Types
// ============================================================================

/**
 * Interrupt data for human-in-the-loop interactions
 */
export interface InterruptData {
  id: string;
  instruction: string;
  data: InterruptPayload;
  options?: string[];
}

/**
 * Payload data for interrupts
 */
export interface InterruptPayload {
  plan?: ExecutionPlan;
  query?: string;
  originalQuery?: string;
  questions?: string[];
  memoryType?: MemoryType;
  prTitle?: string;
  prUrl?: string;
  scope?: string;
  filesChanged?: number;
  interruptReason?: string;
  // QA memory fields
  answer?: string;
  confidence?: number;
  sources?: string[];
  [key: string]: unknown;
}

/**
 * Memory storage type for learning from successful/corrected implementations
 */
export type MemoryType = 'success' | 'correction' | 'qa';

// ============================================================================
// Execution Plan Types
// ============================================================================

/**
 * Execution plan shown during approval flow
 */
export interface ExecutionPlan {
  path?: string;
  steps: PlanStep[];
  currentStepIndex?: number;
}

/**
 * Individual step in an execution plan
 */
export interface PlanStep {
  description: string;
  objective: string;
  query?: string;
  filesToModify?: string[];
  filesToAdd?: string[];
  filesToDelete?: string[];
  successCriteria?: string[];
  constraints?: PlanConstraints;
}

/**
 * Constraints for a plan step
 */
export interface PlanConstraints {
  implementationDetails?: string;
  dependencies?: string[];
  estimatedComplexity?: 'low' | 'medium' | 'high';
}

// ============================================================================
// Validation Types
// ============================================================================

/**
 * Validation error severity
 */
export type ValidationSeverity = 'error' | 'warning' | 'info';

/**
 * Validation error data for displaying build/lint/test errors
 */
export interface ValidationError {
  type: 'typescript' | 'eslint' | 'test' | 'build' | 'other';
  severity: ValidationSeverity;
  message: string;
  file?: string;
  line?: number;
  column?: number;
  rule?: string;
}

/**
 * Validation result summary
 */
export interface ValidationResult {
  passed: boolean;
  errors: ValidationError[];
  warnings: ValidationError[];
  summary?: string;
}

// ============================================================================
// Stream / SSE Types
// ============================================================================

/**
 * SSE event types from the backend
 */
export type SSEEventType = 'message' | 'status' | 'interrupt' | 'error' | 'done';

/**
 * SSE event data structure
 */
export interface SSEEvent {
  type: SSEEventType;
  data: unknown;
  timestamp?: string;
}

// ============================================================================
// Stream Message Types
// ============================================================================

/**
 * Enum for all stream message types
 */
export enum StreamMessageType {
  /** Real-time status updates from nodes (stream.writeLoading, etc) */
  STATUS = 'status',
  /** PR creation result from ship node */
  PR_RESULT = 'pr-result',
  /** Validation failure details from validate node */
  VALIDATION_ERROR = 'validation-error',
  /** Sandbox code changes (git diff) from showSandboxChanges node */
  SANDBOX_DIFF = 'sandbox-diff',
  /** Q&A answer from formatResult node */
  QA_ANSWER = 'qa-answer',
}

/**
 * Status level for workflow messages
 */
export type StatusLevel = 'loading' | 'success' | 'error' | 'warning' | 'info';

/**
 * Status icon enum for workflow status messages
 * Used instead of raw emoji strings for type safety
 */
export enum StatusIcon {
  // Workflow phases
  SEARCH = 'search',
  ANALYZE = 'analyze',
  PLAN = 'plan',
  CODE = 'code',
  BUILD = 'build',
  TEST = 'test',
  SHIP = 'ship',
  SAVE = 'save',
  THINK = 'think',
  MEMORY = 'memory',
  WRITE = 'write',
  CHECK = 'check',

  // Status indicators
  SUCCESS = 'success',
  ERROR = 'error',
  WARNING = 'warning',
  INFO = 'info',
  LOADING = 'loading',
}

/**
 * Progress detail metadata - operation-specific rich data
 */
export interface ProgressMetadata {
  // Semantic search metadata
  query?: string;
  repository?: string;
  documentsFound?: number;
  topMatches?: Array<{
    file: string;
    score: number;
  }>;

  // Ranking/filtering metadata
  snippetsInitial?: number;
  snippetsFiltered?: number;
  confidenceScore?: number;
  tokensBudget?: {
    used: number;
    total: number;
  };

  // Domain knowledge metadata
  modules?: string[];
  filesAnalyzed?: number;
  tokensUsed?: number;

  // LLM operation metadata
  model?: string;
  tools?: string[];
  toolCalls?: Array<{
    tool: string;
    args: string;
    status: 'pending' | 'running' | 'completed' | 'failed';
    duration?: number;
  }>;

  // Final context metadata
  filesInContext?: number;
  totalTokens?: number;
  files?: Array<{
    file: string;
    score: number;
    source?: string;
  }>;

  // Generic metadata
  [key: string]: unknown;
}

/**
 * Detailed progress item for expandable status
 */
export interface ProgressDetail {
  id: string;
  message: string;
  timestamp: string;
  duration?: number; // milliseconds
  status: 'pending' | 'running' | 'completed' | 'failed';
  metadata?: ProgressMetadata;
}

/**
 * Status item for displaying workflow progress in messages
 */
export interface StatusItem {
  status: StatusLevel;
  message: string;
  icon?: StatusIcon;
  /** Nested progress details for expandable display */
  details?: ProgressDetail[];
  timestamp?: string;
  /** Unique ID for updating this status item */
  id?: string;
  /** Flag to indicate this item can be expanded */
  isExpandable?: boolean;
}

/**
 * Structured status message from backend nodes
 * Sent via stream.writeLoading/writeSuccess/writeError/etc
 */
export interface StatusMessage {
  type: StreamMessageType.STATUS;
  status: StatusLevel;
  message: string;
  /** Icon identifier - mapped to emoji on frontend */
  icon?: StatusIcon;
  /** Nested progress details for expandable display */
  details?: ProgressDetail[];
  /** Unique ID for updating this status item */
  id?: string;
  /** Timestamp when this status was created */
  timestamp?: string;
  /** Flag to indicate this item can be expanded */
  isExpandable?: boolean;
}

/**
 * PR result message from ship node
 */
export interface PRResultMessage {
  type: StreamMessageType.PR_RESULT;
  data: PRData;
}

/**
 * Validation error message from validate node
 */
export interface ValidationErrorMessage {
  type: StreamMessageType.VALIDATION_ERROR;
  data: {
    title: string;
    errors: string;
  };
}

/**
 * File diff data from sandbox changes
 */
export interface FileDiff {
  path: string;
  diff: string;
  hasChanges: boolean;
}

/**
 * Sandbox diff message from showSandboxChanges node
 */
export interface SandboxDiffMessage {
  type: StreamMessageType.SANDBOX_DIFF;
  data: {
    changes: FileDiff[];
    modifiedCount: number;
    totalCount: number;
  };
}

/**
 * Q&A answer message from formatResult node
 */
export interface QAAnswerMessage {
  type: StreamMessageType.QA_ANSWER;
  content: string;
  isQAAnswer?: boolean;
  repoUrl?: string | null;
}

/**
 * Union type for all stream messages
 */
export type StreamMessage = StatusMessage | PRResultMessage | ValidationErrorMessage | SandboxDiffMessage | QAAnswerMessage;

// ============================================================================
// API Response Types
// ============================================================================

/**
 * Standard API response wrapper
 */
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: ApiError;
}

/**
 * API error structure
 */
export interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}
