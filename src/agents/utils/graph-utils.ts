/**
 * Simple functional wrappers for LangGraph interrupt and Command patterns
 */

import { interrupt, Command } from '@langchain/langgraph';

export interface ClarificationRequest {
  instruction: string;
  originalQuery: string;
  questions: string[];
  interruptReason?: string;
}

export interface ApprovalRequest {
  instruction: string;
  data: Record<string, unknown>;
  options: string[];
}

/**
 * Requests clarification from user via interrupt
 */
export function requestClarification<T>(data: ClarificationRequest): T {
  return interrupt(data) as T;
}

/**
 * Requests approval from user via interrupt
 */
export function requestApproval<T>(data: ApprovalRequest): T {
  return interrupt(data) as T;
}

/**
 * Routes to a subgraph with state update
 */
export function routeTo<TState = unknown>(subgraph: string, state: Partial<TState>): Command {
  return new Command({ goto: subgraph, update: state });
}

/**
 * Creates a resume command to continue execution after an interrupt
 */
export function resumeFromInterrupt<TValue = unknown, NodeName extends string = string>(value: TValue): Command<TValue, never, NodeName> {
  return new Command({ resume: value });
}