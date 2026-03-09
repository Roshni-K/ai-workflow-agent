/**
 * HITL Service Types
 */

import type { ValidationResult, Patch, ContextBundle } from '@/agents/types/contracts';

export type HITLContext = {
  errors?: ValidationResult[];
  patch?: Patch;
  context?: ContextBundle;
  retryCount?: number;
};

export type HITLRequest = {
  threadId: string;
  context: HITLContext;
  timestamp: Date;
  status: 'pending' | 'resolved';
};

export type HITLDecision = {
  decision: 'retry' | 'approve' | 'reject';
  guidance?: string;
};

export type NotificationPayload = {
  threadId: string;
  message: string;
  context: HITLContext;
  actionUrl?: string;
};
