/**
 * Chat Types
 *
 * Re-exports message types from the centralized types module.
 * Components should import from this file for chat-specific types.
 */

// Re-export from centralized types
export type {
  Message,
  MessageRole,
  MessageStatus,
  MessageMetadata,
  PRData,
  PRStatus,
  InterruptData,
  InterruptPayload,
  ExecutionPlan,
  PlanStep,
  PlanConstraints,
  ValidationError,
  ValidationResult,
  ValidationSeverity,
  StatusLevel,
  StatusItem,
  StatusMessage,
  PRResultMessage,
  ValidationErrorMessage,
  SandboxDiffMessage,
  FileDiff,
  StreamMessage,
  QAAnswerMessage,
  ProgressDetail,
  ProgressMetadata,
} from '@/lib/types/messages';

// Re-export enums
export { StreamMessageType, StatusIcon } from '@/lib/types/messages';

// Re-export type guards and factories
export {
  isMessage,
  isInterruptData,
  isPRData,
  isExecutionPlan,
  isStatusMessage,
  isPRResultMessage,
  isValidationErrorMessage,
  isSandboxDiffMessage,
  isQAAnswerMessage,
  parseStreamMessage,
  createMessage,
  createUserMessage,
  createAssistantMessage,
} from '@/lib/helpers/message';
