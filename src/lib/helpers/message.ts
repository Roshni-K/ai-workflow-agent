/**
 * Message Helper Functions
 *
 * Type guards and factory functions for message types.
 */

import { isObject, hasKeys } from '@/lib/utils/object';
import {
  StreamMessageType,
  type Message,
  type MessageRole,
  type StatusMessage,
  type PRResultMessage,
  type ValidationErrorMessage,
  type SandboxDiffMessage,
  type QAAnswerMessage,
  type StreamMessage,
  type InterruptData,
  type PRData,
  type ExecutionPlan,
} from '@/lib/types/messages';

// ============================================================================
// Stream Message Type Guards
// ============================================================================

/**
 * Check if object is a valid stream message with a type field
 */
function isStreamMessageObject(obj: unknown): obj is { type: StreamMessageType } {
  return isObject(obj) && 'type' in obj;
}

/**
 * Type guard for StatusMessage
 */
export function isStatusMessage(obj: unknown): obj is StatusMessage {
  return (
    isStreamMessageObject(obj) &&
    obj.type === StreamMessageType.STATUS &&
    'status' in obj &&
    'message' in obj
  );
}

/**
 * Type guard for PRResultMessage
 */
export function isPRResultMessage(obj: unknown): obj is PRResultMessage {
  return isStreamMessageObject(obj) && obj.type === StreamMessageType.PR_RESULT && 'data' in obj;
}

/**
 * Type guard for ValidationErrorMessage
 */
export function isValidationErrorMessage(obj: unknown): obj is ValidationErrorMessage {
  return (
    isStreamMessageObject(obj) && obj.type === StreamMessageType.VALIDATION_ERROR && 'data' in obj
  );
}

/**
 * Type guard for SandboxDiffMessage
 */
export function isSandboxDiffMessage(obj: unknown): obj is SandboxDiffMessage {
  return (
    isStreamMessageObject(obj) && obj.type === StreamMessageType.SANDBOX_DIFF && 'data' in obj
  );
}

/**
 * Type guard for QAAnswerMessage
 */
export function isQAAnswerMessage(obj: unknown): obj is QAAnswerMessage {
  return (
    isStreamMessageObject(obj) &&
    obj.type === StreamMessageType.QA_ANSWER &&
    'content' in obj &&
    typeof (obj as Record<string, unknown>).content === 'string'
  );
}

/**
 * Parse a stream message and return its type, or null if invalid
 */
export function parseStreamMessage(obj: unknown): StreamMessage | null {
  if (!isStreamMessageObject(obj)) return null;

  switch (obj.type) {
    case StreamMessageType.STATUS:
      return 'status' in obj && 'message' in obj ? (obj as StatusMessage) : null;
    case StreamMessageType.PR_RESULT:
      return 'data' in obj ? (obj as PRResultMessage) : null;
    case StreamMessageType.VALIDATION_ERROR:
      return 'data' in obj ? (obj as ValidationErrorMessage) : null;
    case StreamMessageType.SANDBOX_DIFF:
      return 'data' in obj ? (obj as SandboxDiffMessage) : null;
    default:
      return null;
  }
}

// ============================================================================
// General Type Guards
// ============================================================================

/**
 * Type guard for Message
 */
export function isMessage(obj: unknown): obj is Message {
  return isObject(obj) && hasKeys(obj, 'id', 'role', 'content', 'timestamp');
}

/**
 * Type guard for InterruptData
 */
export function isInterruptData(obj: unknown): obj is InterruptData {
  return isObject(obj) && hasKeys(obj, 'id', 'instruction', 'data');
}

/**
 * Type guard for PRData
 */
export function isPRData(obj: unknown): obj is PRData {
  return isObject(obj) && hasKeys(obj, 'title', 'url', 'status');
}

/**
 * Type guard for ExecutionPlan
 */
export function isExecutionPlan(obj: unknown): obj is ExecutionPlan {
  return isObject(obj) && 'steps' in obj && Array.isArray(obj.steps);
}

// ============================================================================
// Factory Functions
// ============================================================================

/**
 * Create a new message with default values
 */
export function createMessage(
  role: MessageRole,
  content: string,
  options?: Partial<Omit<Message, 'id' | 'role' | 'content'>>
): Message {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    timestamp: new Date(),
    status: 'sent',
    ...options,
  };
}

/**
 * Create a user message
 */
export function createUserMessage(content: string): Message {
  return createMessage('user', content);
}

/**
 * Create an assistant message
 */
export function createAssistantMessage(
  content: string,
  options?: Partial<Omit<Message, 'id' | 'role' | 'content'>>
): Message {
  return createMessage('assistant', content, options);
}
