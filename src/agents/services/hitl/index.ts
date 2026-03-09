/**
 * HITL Service
 *
 * Manages human-in-the-loop interactions.
 *
 * Contract: See README.md
 */

import type { HITLContext, HITLRequest, HITLDecision } from './types';

export class HITLService {
  // TODO: Add dependencies in constructor
  // - notificationChannels: NotificationChannel[] (webhook, email, Slack)

  /**
   * Notify human that input is needed
   *
   * Sends notification via configured channels (webhook, email, etc.)
   * and stores the pending review request.
   *
   * @param threadId - Thread identifier
   * @param context - Context for human review (errors, patch, etc.)
   */
  async notifyHuman(_threadId: string, _context: HITLContext): Promise<void> {
    // TODO: Implement
    // 1. Store pending review (in-memory Map or external store)
    // 2. Build notification payload
    // 3. Send via configured channels (webhook, email, Slack)
    // 4. Log notification sent
    throw new Error('Not implemented');
  }

  /**
   * Get pending review for a thread
   *
   * @param threadId - Thread identifier
   * @returns Pending review request or null
   */
  async getPendingReview(_threadId: string): Promise<HITLRequest | null> {
    // TODO: Implement
    // 1. Lookup pending review by threadId
    // 2. Return HITLRequest or null
    throw new Error('Not implemented');
  }

  /**
   * Submit human decision and resume graph
   *
   * @param threadId - Thread identifier
   * @param decision - Human decision (retry/approve/reject)
   */
  async submitDecision(_threadId: string, _decision: HITLDecision): Promise<void> {
    // TODO: Implement
    // 1. Validate pending review exists
    // 2. Mark review as resolved
    // 3. Update graph state with decision
    // 4. Resume graph execution
    throw new Error('Not implemented');
  }
}
