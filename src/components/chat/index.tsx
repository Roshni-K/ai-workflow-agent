'use client';

import { useState, useEffect, useCallback } from 'react';
import { ChatHeader } from './chat-header';
import { MessageList } from './message-list';
import { ChatInput } from './chat-input';
import { useStreamChat } from './hooks/use-stream-chat';
import { local, StorageKeys } from '@/lib/utils/storage';

export function ChatInterface() {
  const [input, setInput] = useState('');
  const [threadId, setThreadId] = useState(() => `thread_${Date.now()}`);
  const [selectedRepo, setSelectedRepo] = useState<string | null>(null);

  // Restore draft message on mount
  useEffect(() => {
    const result = local.get<string>(StorageKeys.PENDING_MESSAGE);
    if (result.success && result.data) {
      setInput(result.data);
    }

    const repoResult = local.get<string>(StorageKeys.SELECTED_REPO);
    if (repoResult.success && repoResult.data) {
      setSelectedRepo(repoResult.data);
    }
  }, []);

  const {
    messages,
    isLoading,
    currentInterrupt,
    isWaitingForInput,
    sendMessage,
    handleInterruptResponse,
    cancelInterrupt,
  } = useStreamChat(threadId, selectedRepo);

  // Handle repo change - reset thread to start fresh conversation
  const handleRepoChange = useCallback((repoName: string) => {
    // Don't show warning if user is selecting the same repo (no actual change)
    if (repoName === selectedRepo) {
      return;
    }

    // Warn user if they have messages in current conversation
    if (messages.length > 0) {
      const confirmed = window.confirm(
        'Switching repositories will clear the current chat conversation. Do you want to continue?'
      );
      if (!confirmed) {
        return; // User cancelled - don't switch repo
      }
    }

    setSelectedRepo(repoName);
    local.set(StorageKeys.SELECTED_REPO, repoName);
    setThreadId(`thread_${Date.now()}`); // Force new thread when switching repos
  }, [messages.length, selectedRepo]);

  // Persist draft message on change
  const handleInputChange = useCallback((value: string) => {
    setInput(value);
    if (value.trim()) {
      local.set(StorageKeys.PENDING_MESSAGE, value);
    } else {
      local.remove(StorageKeys.PENDING_MESSAGE);
    }
  }, []);

  const handleSubmit = async () => {
    if (!input.trim() || isLoading) return;
    const content = input;
    setInput('');
    local.remove(StorageKeys.PENDING_MESSAGE);
    await sendMessage(content);
  };

  return (
    <div className="flex h-screen flex-col bg-gradient-to-b from-background to-muted/20">
      <ChatHeader
        selectedRepo={selectedRepo}
        onRepoChange={handleRepoChange}
      />

      <MessageList
        messages={messages}
        isLoading={isLoading}
        currentInterrupt={currentInterrupt}
        isWaitingForInput={isWaitingForInput}
        onInterruptRespond={handleInterruptResponse}
        onInterruptCancel={cancelInterrupt}
      />

      <ChatInput
        value={input}
        onChange={handleInputChange}
        onSubmit={handleSubmit}
        isLoading={isLoading}
        isWaitingForInput={isWaitingForInput}
      />
    </div>
  );
}

// Re-export types for external use
export type { Message, PRData, InterruptData } from './types';
