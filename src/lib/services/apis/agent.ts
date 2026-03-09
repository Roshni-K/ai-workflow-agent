/**
 * Agent API Service
 *
 * Wrapper functions for agent-related API calls.
 * These return raw Response objects for SSE stream processing.
 */

import { http } from './client';

/**
 * Start a new chat conversation
 * Returns raw Response for SSE streaming
 */
export async function startChat(query: string, threadId: string, selectedRepo?: string | null): Promise<Response> {
  return http.stream('/agent/chat', { query, threadId, selectedRepo });
}

/**
 * Resume a conversation after interrupt
 * Returns raw Response for SSE streaming
 * @param interruptReason - Optional; from interrupt payload, used for trace naming (e.g. planApproval, manualApproval)
 */
export async function resumeChat(
  threadId: string,
  userResponse: string,
  interruptReason?: string
): Promise<Response> {
  return http.stream('/agent/resume', {
    threadId,
    userResponse,
    ...(interruptReason != null && { interruptReason }),
  });
}
