'use client';

import { useRef, useEffect } from 'react';
import { Bot, Loader2 } from 'lucide-react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Card } from '@/components/ui/card';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { InterruptPrompt } from '@/components/interrupt-prompt';
import { WelcomeScreen } from './welcome-screen';
import { MessageBubble } from './message-bubble';
import type { Message, InterruptData } from './types';
import * as texts from '@/lib/constants/texts';

interface MessageListProps {
  messages: Message[];
  isLoading: boolean;
  currentInterrupt: InterruptData | null;
  isWaitingForInput: boolean;
  onInterruptRespond: (response: string) => void;
  onInterruptCancel: () => void;
}

export function MessageList({
  messages,
  isLoading,
  currentInterrupt,
  isWaitingForInput,
  onInterruptRespond,
  onInterruptCancel,
}: MessageListProps) {
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  return (
    <div className="flex-1 overflow-hidden">
      <ScrollArea className="h-full" ref={scrollAreaRef}>
        <div className="container max-w-3xl mx-auto px-4 py-6">
          {messages.length === 0 ? (
            <WelcomeScreen />
          ) : (
            <div className="space-y-6">
              {messages.map((message) => (
                <MessageBubble key={message.id} message={message} />
              ))}
              {isLoading && (
                <div className="flex gap-3 items-start animate-slide-in-left">
                  <Avatar className="h-9 w-9 shadow-sm flex-shrink-0">
                    <AvatarFallback className="bg-primary text-primary-foreground">
                      <Bot className="h-5 w-5" />
                    </AvatarFallback>
                  </Avatar>
                  <Card className="p-4 shadow-sm bg-card/50 backdrop-blur-sm">
                    <div className="flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                      <span className="text-sm text-muted-foreground">{texts.CHAT_LOADING_THINKING}</span>
                    </div>
                  </Card>
                </div>
              )}
              {currentInterrupt && isWaitingForInput && (
                <div className="mt-4">
                  <InterruptPrompt
                    interrupt={currentInterrupt}
                    onRespond={onInterruptRespond}
                    onCancel={onInterruptCancel}
                  />
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
