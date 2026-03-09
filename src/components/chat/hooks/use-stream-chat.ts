'use client';

import { useState, useCallback, useEffect } from 'react';
import type { Message, PRData, InterruptData, StatusMessage, StatusItem, SandboxDiffMessage, FileDiff, QAAnswerMessage, ProgressDetail } from '../types';
import { isStatusMessage, isPRResultMessage, isSandboxDiffMessage, isQAAnswerMessage } from '../types';
import { extractContentFromUpdate } from '../utils/extract-content';
import { startChat, resumeChat } from '@/lib/services/apis';
import { streamLogger } from '@/lib/utils/logger';
import { ProgressOperation } from '@/agents/utils/progress-tracker';
import { toast } from '@/lib/utils/toast';
import * as texts from '@/lib/constants/texts';

// ============================================================================
// Types
// ============================================================================

interface ProgressUpdateMessage extends StatusMessage {
  operation?: ProgressOperation;
  statusId?: string;
  detail?: ProgressDetail;
  detailId?: string;
  updates?: Partial<ProgressDetail>;
}

interface UseStreamChatReturn {
  messages: Message[];
  isLoading: boolean;
  currentInterrupt: InterruptData | null;
  isWaitingForInput: boolean;
  sendMessage: (content: string) => Promise<void>;
  handleInterruptResponse: (response: string) => Promise<void>;
  cancelInterrupt: () => void;
}

/** Mutable refs passed through the stream processing pipeline */
interface StreamRefs {
  assistantContentRef: { current: string };
  statusItemsRef: { current: StatusItem[] };
  statusItemsMapRef: { current: Map<string, StatusItem> };
  sandboxDiffRef: { current: { changes: FileDiff[]; modifiedCount: number; totalCount: number } | undefined };
}

// ============================================================================
// Helper: upsert assistant message in state
// ============================================================================

function upsertAssistantMessage(
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>,
  assistantMessageId: string,
  patch: Partial<Message>
) {
  setMessages((prev) => {
    const exists = prev.find((m) => m.id === assistantMessageId);
    if (exists) {
      return prev.map((m) => (m.id === assistantMessageId ? { ...m, ...patch } : m));
    }
    return [
      ...prev,
      { id: assistantMessageId, role: 'assistant', content: '', timestamp: new Date(), ...patch },
    ];
  });
}

// ============================================================================
// Helper: extract interrupt data from parsed SSE chunk
// ============================================================================

function extractInterrupt(parsed: unknown, currentEvent: string): InterruptData | null {
  let interruptData = null;

  if (currentEvent === 'interrupt' || (parsed as Record<string, unknown>).__interrupt__) {
    interruptData = (parsed as Record<string, unknown>).__interrupt__;
  } else if (Array.isArray(parsed) && parsed.length === 2 && (parsed[1] as Record<string, unknown>)?.__interrupt__) {
    streamLogger.debug('Detected interrupt in subgraph format');
    interruptData = (parsed[1] as Record<string, unknown>).__interrupt__;
  }

  if (!interruptData || !Array.isArray(interruptData) || interruptData.length === 0) {
    return null;
  }

  const interrupt = interruptData[0] as {
    id?: string;
    value?: {
      instruction?: string;
      originalQuery?: string;
      questions?: string[];
      data?: Record<string, unknown>;
      options?: string[];
      [key: string]: unknown;
    };
  };

  const { instruction, originalQuery, questions, data, options, interruptReason } = (interrupt.value || interrupt) as {
    instruction?: string;
    originalQuery?: string;
    questions?: string[];
    data?: Record<string, unknown>;
    options?: string[];
    interruptReason?: string;
  };

  return {
    id: interrupt.id || `interrupt_${Date.now()}`,
    instruction: instruction || 'Please provide input',
    data: {
      ...(data || {}),
      ...(originalQuery != null && { originalQuery }),
      ...(questions != null && { questions }),
      ...(interruptReason != null && { interruptReason }),
    },
    options,
  };
}

// ============================================================================
// Helper: apply incremental progress operation to status items map
// ============================================================================

function applyProgressOperation(
  statusMsg: ProgressUpdateMessage,
  statusId: string,
  refs: Pick<StreamRefs, 'statusItemsRef' | 'statusItemsMapRef'>
): void {
  const { statusItemsRef, statusItemsMapRef } = refs;
  const operation = statusMsg.operation!;
  const existing = statusItemsMapRef.current.get(statusId);

  switch (operation) {
    case ProgressOperation.INIT: {
      const item: StatusItem = {
        status: statusMsg.status,
        message: statusMsg.message,
        icon: statusMsg.icon,
        details: [],
        id: statusId,
        timestamp: statusMsg.timestamp,
        isExpandable: true,
      };
      statusItemsMapRef.current.set(statusId, item);
      break;
    }

    case ProgressOperation.ADD: {
      if (!statusMsg.detail || !existing) break;
      statusItemsMapRef.current.set(statusId, {
        ...existing,
        details: [...(existing.details || []), statusMsg.detail],
        message: statusMsg.message,
      });
      break;
    }

    case ProgressOperation.UPDATE:
    case ProgressOperation.COMPLETE:
    case ProgressOperation.FAIL: {
      if (!statusMsg.detailId || !statusMsg.updates || !existing) break;
      const details = existing.details || [];
      const idx = details.findIndex((d) => d.id === statusMsg.detailId);
      if (idx === -1) break;
      const updatedDetails = [...details];
      updatedDetails[idx] = { ...details[idx], ...statusMsg.updates };
      statusItemsMapRef.current.set(statusId, {
        ...existing,
        details: updatedDetails,
        message: statusMsg.message,
      });
      break;
    }
  }

  statusItemsRef.current = Array.from(statusItemsMapRef.current.values());
}

// ============================================================================
// Helper: handle a status message (incremental or legacy)
// ============================================================================

function handleStatusMessage(
  parsedObj: Record<string, unknown>,
  refs: Pick<StreamRefs, 'statusItemsRef' | 'statusItemsMapRef'>
): void {
  const statusMsg = parsedObj as unknown as ProgressUpdateMessage;
  const operation = statusMsg.operation;
  const statusId = statusMsg.statusId || statusMsg.id;

  streamLogger.debug('Received status message', {
    operation,
    statusId,
    status: statusMsg.status,
    message: statusMsg.message,
    icon: statusMsg.icon,
    hasDetails: !!statusMsg.details,
    detailsCount: (statusMsg.details || []).length,
  });

  // Incremental progress update
  if (operation && statusId) {
    applyProgressOperation(statusMsg, statusId, refs);
    return;
  }

  // Legacy: full status message
  const statusItem: StatusItem = {
    status: statusMsg.status,
    message: statusMsg.message,
    icon: statusMsg.icon,
    details: statusMsg.details,
    id: statusId,
    timestamp: statusMsg.timestamp,
    isExpandable: !!statusMsg.details && statusMsg.details.length > 0,
  };

  const key = statusId && refs.statusItemsMapRef.current.has(statusId)
    ? statusId
    : statusId || `status_${Date.now()}`;
  statusItem.id = key;
  refs.statusItemsMapRef.current.set(key, statusItem);
  refs.statusItemsRef.current = Array.from(refs.statusItemsMapRef.current.values());
}

// ============================================================================
// Chunk handlers — each returns ChunkResult if it handled the message, null otherwise
// ============================================================================

interface ChunkResult {
  shouldStop: boolean;
  interruptData?: InterruptData;
}

const CONTINUE: ChunkResult = { shouldStop: false };

type ChunkHandlerArgs = {
  parsed: unknown;
  parsedObj: Record<string, unknown>;
  refs: StreamRefs;
  assistantMessageId: string;
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  selectedRepo?: string | null;
};

function handleError({ parsedObj, refs, assistantMessageId, setMessages }: ChunkHandlerArgs): ChunkResult | null {
  if (!parsedObj.error) return null;
  const errorMsg = String(parsedObj.error);
  streamLogger.error('Stream error', { error: errorMsg });

  const isConnectionError = errorMsg.includes('ECONNREFUSED') || errorMsg.includes('connect');
  const displayMsg = isConnectionError ? texts.CHAT_ERROR_CONNECTION : texts.CHAT_ERROR_GENERAL;
  toast.error(displayMsg, { description: errorMsg });

  refs.assistantContentRef.current = displayMsg;
  upsertAssistantMessage(setMessages, assistantMessageId, { content: displayMsg });
  return { shouldStop: true };
}

function handleStatus({ parsedObj, refs, assistantMessageId, setMessages }: ChunkHandlerArgs): ChunkResult | null {
  if (!isStatusMessage(parsedObj)) return null;
  handleStatusMessage(parsedObj, refs);
  upsertAssistantMessage(setMessages, assistantMessageId, {
    content: refs.assistantContentRef.current,
    statusItems: refs.statusItemsRef.current,
  });
  return CONTINUE;
}

function handleSandboxDiff({ parsedObj, refs, assistantMessageId, setMessages }: ChunkHandlerArgs): ChunkResult | null {
  if (!isSandboxDiffMessage(parsedObj)) return null;
  const diffMsg = parsedObj as SandboxDiffMessage;
  streamLogger.debug('Received sandbox diff message', { diffMsg });

  if (refs.sandboxDiffRef.current) {
    const existingMap = new Map(refs.sandboxDiffRef.current.changes.map((c) => [c.path, c]));
    diffMsg.data.changes.forEach((c) => existingMap.set(c.path, c));
    const merged = Array.from(existingMap.values());
    refs.sandboxDiffRef.current = {
      changes: merged,
      modifiedCount: merged.filter((c) => c.hasChanges).length,
      totalCount: merged.length,
    };
  } else {
    refs.sandboxDiffRef.current = diffMsg.data;
  }

  upsertAssistantMessage(setMessages, assistantMessageId, {
    sandboxDiff: refs.sandboxDiffRef.current,
  });
  return CONTINUE;
}

function handleQAAnswer({ parsed, refs, assistantMessageId, setMessages, selectedRepo }: ChunkHandlerArgs): ChunkResult | null {
  if (!isQAAnswerMessage(parsed)) return null;
  const qaMsg = parsed as QAAnswerMessage;
  refs.assistantContentRef.current = qaMsg.content;
  upsertAssistantMessage(setMessages, assistantMessageId, {
    content: qaMsg.content,
    isQAAnswer: true,
    repoUrl: qaMsg.repoUrl || selectedRepo,
  });
  return CONTINUE;
}

function handleContent({ parsed, refs, assistantMessageId, setMessages }: ChunkHandlerArgs): ChunkResult | null {
  let content = extractContentFromUpdate(parsed);
  if (!content) return null;

  let prData: PRData | undefined;
  try {
    const parsedData = JSON.parse(content);
    if (isPRResultMessage(parsedData)) {
      prData = parsedData.data;
      content = '';
    }
  } catch {
    // Not JSON — treat as regular content
  }

  if (content) {
    refs.assistantContentRef.current += (refs.assistantContentRef.current ? '\n\n' : '') + content;
  }

  upsertAssistantMessage(setMessages, assistantMessageId, {
    content: refs.assistantContentRef.current,
    ...(prData && { prData }),
  });
  return CONTINUE;
}

const CHUNK_HANDLERS = [handleError, handleStatus, handleSandboxDiff, handleQAAnswer, handleContent];

// ============================================================================
// Hook
// ============================================================================

export function useStreamChat(threadId: string, selectedRepo?: string | null): UseStreamChatReturn {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [currentInterrupt, setCurrentInterrupt] = useState<InterruptData | null>(null);
  const [isWaitingForInput, setIsWaitingForInput] = useState(false);

  useEffect(() => {
    setMessages([]);
    setCurrentInterrupt(null);
    setIsWaitingForInput(false);
    setIsLoading(false);
  }, [threadId]);

  // --------------------------------------------------------------------------
  // Process a single parsed SSE chunk
  // --------------------------------------------------------------------------
  const processStreamChunk = useCallback((
    parsed: unknown,
    currentEvent: string,
    assistantMessageId: string,
    refs: StreamRefs,
    setMessages: React.Dispatch<React.SetStateAction<Message[]>>
  ): ChunkResult => {
    const interrupt = extractInterrupt(parsed, currentEvent);
    if (interrupt) return { shouldStop: true, interruptData: interrupt };

    const args: ChunkHandlerArgs = {
      parsed,
      parsedObj: parsed as Record<string, unknown>,
      refs,
      assistantMessageId,
      setMessages,
      selectedRepo,
    };

    for (const handler of CHUNK_HANDLERS) {
      const result = handler(args);
      if (result) return result;
    }

    return CONTINUE;
  }, [selectedRepo]);

  // --------------------------------------------------------------------------
  // Read SSE stream
  // --------------------------------------------------------------------------
  const readStream = useCallback(async (
    reader: ReadableStreamDefaultReader<Uint8Array>,
    assistantMessageId: string,
    onInterrupt: (data: InterruptData) => void
  ) => {
    const decoder = new TextDecoder();
    const refs: StreamRefs = {
      assistantContentRef: { current: '' },
      statusItemsRef: { current: [] },
      statusItemsMapRef: { current: new Map() },
      sandboxDiffRef: { current: undefined },
    };
    let currentEvent = '';
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;

        if (trimmed.startsWith('event: ')) {
          currentEvent = trimmed.slice(7);
          continue;
        }

        if (trimmed.startsWith('data: ')) {
          const data = trimmed.slice(6);
          if (data === '[DONE]') continue;

          try {
            const parsed = JSON.parse(data);
            const result = processStreamChunk(parsed, currentEvent, assistantMessageId, refs, setMessages);
            if (result.shouldStop && result.interruptData) {
              onInterrupt(result.interruptData);
              return;
            }
            currentEvent = '';
          } catch (err) {
            if (data.length > 0 && !data.startsWith('{')) {
              streamLogger.warn('Failed to parse SSE data', { error: err, data });
            }
          }
        }
      }
    }

    // Flush remaining buffer
    if (buffer.trim()) {
      const trimmed = buffer.trim();
      if (trimmed.startsWith('data: ')) {
        const data = trimmed.slice(6);
        if (data !== '[DONE]') {
          try {
            const parsed = JSON.parse(data);
            processStreamChunk(parsed, currentEvent, assistantMessageId, refs, setMessages);
          } catch (err) {
            streamLogger.warn('Failed to parse final SSE data', { error: err, data });
          }
        }
      }
    }
  }, [processStreamChunk]);

  // --------------------------------------------------------------------------
  // Public API
  // --------------------------------------------------------------------------
  const sendMessage = useCallback(async (content: string) => {
    if (!content.trim() || isLoading) return;

    const userMessage: Message = {
      id: `msg_${Date.now()}`,
      role: 'user',
      content: content.trim(),
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setIsLoading(true);

    try {
      const response = await startChat(userMessage.content, threadId, selectedRepo);
      const reader = response.body?.getReader();
      if (!reader) throw new Error('No response body');

      const assistantMessageId = `msg_${Date.now()}_assistant`;
      await readStream(reader, assistantMessageId, (interruptData) => {
        setCurrentInterrupt(interruptData);
        setIsWaitingForInput(true);
        setIsLoading(false);
      });
    } catch (error) {
      streamLogger.error('Error sending message', { error });
      setMessages((prev) => [
        ...prev,
        { id: `msg_${Date.now()}_error`, role: 'assistant', content: texts.CHAT_ERROR_GENERAL, timestamp: new Date() },
      ]);
    } finally {
      setIsLoading(false);
    }
  }, [isLoading, threadId, selectedRepo, readStream]);

  const handleInterruptResponse = useCallback(async (response: string) => {
    streamLogger.debug('Interrupt response', { response });
    const interruptReason = currentInterrupt?.data?.interruptReason;
    setCurrentInterrupt(null);
    setIsWaitingForInput(false);
    setIsLoading(true);

    let newInterruptDetected = false;

    try {
      const res = await resumeChat(threadId, response, interruptReason);
      const reader = res.body?.getReader();
      if (!reader) throw new Error('No response body');

      const assistantMessageId = `msg_${Date.now()}_assistant`;
      await readStream(reader, assistantMessageId, (interruptData) => {
        newInterruptDetected = true;
        setCurrentInterrupt(interruptData);
        setIsWaitingForInput(true);
        setIsLoading(false);
      });
    } catch (error) {
      streamLogger.error('Error resuming', { error });
      setMessages((prev) => [
        ...prev,
        { id: `msg_${Date.now()}_error`, role: 'assistant', content: texts.CHAT_ERROR_RESUME, timestamp: new Date() },
      ]);
    } finally {
      if (!newInterruptDetected) {
        setIsLoading(false);
      }
    }
  }, [threadId, readStream, currentInterrupt]);

  const cancelInterrupt = useCallback(() => {
    setCurrentInterrupt(null);
    setIsWaitingForInput(false);
  }, []);

  return {
    messages,
    isLoading,
    currentInterrupt,
    isWaitingForInput,
    sendMessage,
    handleInterruptResponse,
    cancelInterrupt,
  };
}
