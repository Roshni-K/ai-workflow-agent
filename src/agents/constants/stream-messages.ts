/**
 * Centralized stream status messages for AURA agent nodes
 *
 * Complete message objects ready to send via config.writer.
 * No wrapper functions needed - these are the actual SSE messages.
 *
 * Usage:
 * ```typescript
 * const writer = config?.writer;
 * if (writer) writer(QA_CONTEXT_SEARCHING);
 * ```
 */

import { StreamMessageType, StatusIcon, type StatusMessage } from '@/lib/types/messages';

// ============================================================================
// Q&A Subgraph - Context Building
// ============================================================================

export const QA_CONTEXT_SEARCHING: StatusMessage = {
  type: StreamMessageType.STATUS,
  status: 'loading',
  message: 'Searching codebase for relevant information...',
  icon: StatusIcon.SEARCH,
};

export const QA_CONTEXT_EXPANDING: StatusMessage = {
  type: StreamMessageType.STATUS,
  status: 'loading',
  message: 'Expanding search for more context...',
  icon: StatusIcon.SEARCH,
};

export const QA_CONTEXT_FOUND = (count: number): StatusMessage => ({
  type: StreamMessageType.STATUS,
  status: 'success',
  message: `Found ${count} relevant code snippets`,
  icon: StatusIcon.SUCCESS,
});

export const QA_CONTEXT_EXPANDED = (count: number): StatusMessage => ({
  type: StreamMessageType.STATUS,
  status: 'success',
  message: `Expanded context with ${count} code snippets`,
  icon: StatusIcon.SUCCESS,
});

export const QA_CONTEXT_BUILD_FAILED: StatusMessage = {
  type: StreamMessageType.STATUS,
  status: 'error',
  message: 'Failed to build context. Please try again.',
  icon: StatusIcon.ERROR,
};

export const QA_CONTEXT_EXPAND_FAILED: StatusMessage = {
  type: StreamMessageType.STATUS,
  status: 'error',
  message: 'Failed to expand context. Using previous results.',
  icon: StatusIcon.ERROR,
};

// ============================================================================
// Q&A Subgraph - Answer Generation
// ============================================================================

export const QA_GENERATE_ANALYZING: StatusMessage = {
  type: StreamMessageType.STATUS,
  status: 'loading',
  message: 'Analyzing code and generating answer...',
  icon: StatusIcon.ANALYZE,
};

export const QA_GENERATE_SUCCESS: StatusMessage = {
  type: StreamMessageType.STATUS,
  status: 'success',
  message: 'Answer generated successfully',
  icon: StatusIcon.SUCCESS,
};

export const QA_GENERATE_NO_CONTEXT: StatusMessage = {
  type: StreamMessageType.STATUS,
  status: 'error',
  message: 'No context available to answer the question.',
  icon: StatusIcon.ERROR,
};

// ============================================================================
// Q&A Subgraph - Citations
// ============================================================================

export const QA_CITATIONS_FORMATTING: StatusMessage = {
  type: StreamMessageType.STATUS,
  status: 'loading',
  message: 'Formatting answer with citations...',
  icon: StatusIcon.CODE,
};

export const QA_CITATIONS_SUCCESS: StatusMessage = {
  type: StreamMessageType.STATUS,
  status: 'success',
  message: 'Answer formatted with citations',
  icon: StatusIcon.SUCCESS,
};

export const QA_CITATIONS_NO_SNIPPETS: StatusMessage = {
  type: StreamMessageType.STATUS,
  status: 'success',
  message: 'Answer formatted',
  icon: StatusIcon.SUCCESS,
};

// ============================================================================
// Q&A Subgraph - Final Formatting
// ============================================================================

export const QA_FORMAT_PREPARING: StatusMessage = {
  type: StreamMessageType.STATUS,
  status: 'loading',
  message: 'Preparing final answer...',
  icon: StatusIcon.CODE,
};

export const QA_FORMAT_SUCCESS: StatusMessage = {
  type: StreamMessageType.STATUS,
  status: 'success',
  message: '✓ Answer ready',
  icon: StatusIcon.SUCCESS,
};
