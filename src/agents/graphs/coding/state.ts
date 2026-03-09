/**
 * Coding Subgraph State
 *
 * Defines the state structure for the Coding workflow using LangGraph Annotation pattern.
 */

import { Annotation } from '@langchain/langgraph';
import type { BaseMessage } from '@langchain/core/messages';
import type {
  IntentSpec,
  ExecutionPlan,
  ContextBundle,
  Patch,
  ValidationResult,
  PatchDependencyMap,
  PRDraft,
  ErrorHistoryEntry,
} from '@/agents/types/contracts';

/**
 * Coding State
 *
 * Tracks the state of a code change request through the subgraph.
 * Includes messages field for conversation history with automatic message appending.
 */
export const CodingState = Annotation.Root({
  // Input
  intent_spec: Annotation<IntentSpec>,
  threadId: Annotation<string>,

  // Messages - conversation history (automatically appended)
  messages: Annotation<BaseMessage[]>({
    reducer: (existing: BaseMessage[], newMessages: BaseMessage[]) => {
      return [...(existing || []), ...newMessages];
    },
    default: () => [],
  }),
  // Repository Selection - GitHub URL from dropdown
  // Used for multi-repo support: context filtering, sandbox creation, PR targeting
  // REQUIRED: User must explicitly select a repository from the UI
  selectedRepo: Annotation<string | null>({
    reducer: (_, value) => value,
    default: () => null,
  }),

  // Research & Planning
  research: Annotation<string | null>, // Contents of research.md
  plan: Annotation<ExecutionPlan | null>,
  currentStepIndex: Annotation<number>({
    reducer: (_, value) => value,
    default: () => 0,
  }),
  planFeedback: Annotation<string>,
  planRetryCount: Annotation<number>({
    reducer: (_, value) => value,
    default: () => 0,
  }),
  needsResearch: Annotation<boolean>,
  planRejected: Annotation<boolean>,

  // Implementation
  context: Annotation<ContextBundle | null>,
  currentPatch: Annotation<Patch | null>,
  sandboxDir: Annotation<string>, // Thread-specific sandbox directory path
  codePatchDependencies: Annotation<PatchDependencyMap>,
  iteration: Annotation<number>({
    reducer: (x, y) => x + y,
    default: () => 0,
  }),

  // Validation
  validationResult: Annotation<ValidationResult | null>({
    reducer: (_, value) => value,
    default: () => null,
  }),
  validationFeedback: Annotation<string>,
  validationRetryCount: Annotation<number>({
    reducer: (_, value) => value,
    default: () => 0,
  }),
  errorHistory: Annotation<ErrorHistoryEntry[]>({
    reducer: (existing: ErrorHistoryEntry[] = [], newErrors: ErrorHistoryEntry[]) => [
      ...existing,
      ...newErrors,
    ],
    default: () => [],
  }),
  retryCount: Annotation<number>({
    reducer: (_, value) => value,
    default: () => 0,
  }),

  // Human-in-the-loop
  humanDecision: Annotation<'retry' | 'approve' | 'reject' | null>,
  humanGuidance: Annotation<string>,

  // Code approval
  codeApprovalFeedback: Annotation<string>, // User feedback for code regeneration
  sandboxChanges: Annotation<
    Array<{ path: string; diff: string; hasChanges: boolean }> | undefined
  >, // Diff/changes in sandbox for review

  // Output
  prDraft: Annotation<PRDraft | null>,
  shipStatus: Annotation<'success' | 'error' | null>,
  shipMessage: Annotation<string>,
  
  // Memory Storage
  storeMemoryStatus: Annotation<'success' | 'error' | 'skipped' | null>,
  storeMemoryMessage: Annotation<string>,

  // Metadata
  timestamp: Annotation<Date>,
});

export type CodingStateType = typeof CodingState.State;
