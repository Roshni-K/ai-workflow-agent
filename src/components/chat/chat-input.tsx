'use client';

import { useRef, useEffect } from 'react';
import { Textarea } from '@/components/ui/textarea';
import * as texts from '@/lib/constants/texts';

interface ChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  isLoading: boolean;
  isWaitingForInput: boolean;
}

export function ChatInput({
  value,
  onChange,
  onSubmit,
  isLoading,
  isWaitingForInput,
}: ChatInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Focus textarea on mount
  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSubmit();
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    onChange(e.target.value);

    // Auto-resize textarea
    const textarea = e.target;
    textarea.style.height = 'auto';
    textarea.style.height = Math.min(textarea.scrollHeight, 200) + 'px';
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit();

    // Reset textarea height
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  return (
    <div className="border-t bg-card/50 backdrop-blur supports-[backdrop-filter]:bg-card/50 shadow-lg">
      <div className="container max-w-3xl px-4 py-4 mx-auto">
        <form onSubmit={handleSubmit}>
          <Textarea
            ref={textareaRef}
            value={value}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            placeholder={
              isWaitingForInput
                ? texts.CHAT_INPUT_WAITING
                : texts.CHAT_INPUT_PLACEHOLDER
            }
            disabled={isLoading || isWaitingForInput}
            className="min-h-[60px] max-h-[200px] text-sm focus-visible:ring-2 focus-visible:ring-primary/20 transition-all resize-none"
            rows={1}
          />
        </form>
        <p className="mt-3 text-center text-xs text-muted-foreground">
          {texts.DISCLAIMER}
        </p>
      </div>
    </div>
  );
}
