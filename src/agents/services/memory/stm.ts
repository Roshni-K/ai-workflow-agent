import type { BaseCheckpointSaver } from '@langchain/langgraph';
import type { BaseMessage, ValidationResult } from './types';
import { getCheckpointer, createThreadConfig } from './checkpointer';

interface ThreadConfig {
  configurable: { thread_id: string };
}

interface CheckpointState {
  channel_values?: {
    messages?: BaseMessage[];
    errorHistory?: ValidationResult[];
    validationResult?: ValidationResult;
  };
}

interface StateUpdate {
  messages?: BaseMessage[];
  errorHistory?: ValidationResult[];
  validationResult?: ValidationResult;
}

export interface GraphInstance {
  updateState(config: ThreadConfig, update: StateUpdate): Promise<void>;
  getState(config: ThreadConfig): Promise<CheckpointState | null>;
  getStateHistory(config: ThreadConfig): AsyncIterableIterator<unknown>;
}

// ============ STM Operations ============

export async function appendMessage(
  threadId: string, 
  message: BaseMessage, 
  graph: GraphInstance
): Promise<void> {
  const messageWithTimestamp = {
    ...message,
    timestamp: message.timestamp || new Date()
  };
  await graph.updateState(
    { configurable: { thread_id: threadId } }, 
    { messages: [messageWithTimestamp] }
  );
}

export async function logValidation(
  threadId: string, 
  result: ValidationResult, 
  graph: GraphInstance
): Promise<void> {
  await graph.updateState(
    { configurable: { thread_id: threadId } }, 
    { 
      validationResult: result,
      errorHistory: [result]
    }
  );
}

export async function getConversationHistory(
  threadId: string, 
  graph: GraphInstance
): Promise<BaseMessage[]> {
  const config = createThreadConfig(threadId);
  const state = await graph.getState(config);
  return state?.channel_values?.messages ?? [];
}

export async function getErrorHistory(
  threadId: string, 
  graph: GraphInstance
): Promise<ValidationResult[]> {
  const config = createThreadConfig(threadId);
  const state = await graph.getState(config);
  return state?.channel_values?.errorHistory ?? [];
}

export async function getStateHistory(
  threadId: string, 
  graph: GraphInstance
): Promise<unknown[]> {
  const config = createThreadConfig(threadId);
  const history: unknown[] = [];
  for await (const checkpoint of graph.getStateHistory(config)) {
    history.push(checkpoint);
  }
  return history;
}

export async function deleteThread(
  threadId: string, 
  checkpointer?: BaseCheckpointSaver
): Promise<void> {
  const saver = checkpointer ?? await getCheckpointer();
  await saver.deleteThread(threadId);
}