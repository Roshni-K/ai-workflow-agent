'use client';

import { useState } from 'react';
import { Bot, User, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { PRCard } from '@/components/pr-card';
import {
  ValidationErrorCard,
  tryParseValidationError,
} from '@/components/ui/validation-error';
import { SandboxDiffCard } from './sandbox-diff-card';
import { QAAnswerCard } from '@/components/qa-answer-card';
import { ProgressDetails } from './progress-details';
import type { Message, StatusLevel, StatusItem } from './types';
import { StatusIcon } from './types';

interface MessageBubbleProps {
  message: Message;
}

/**
 * Map StatusIcon enum to display emoji
 */
const ICON_TO_EMOJI: Record<StatusIcon, string> = {
  // Workflow phases
  [StatusIcon.SEARCH]: '🔍',
  [StatusIcon.ANALYZE]: '🤖',
  [StatusIcon.PLAN]: '📋',
  [StatusIcon.CODE]: '🔨',
  [StatusIcon.BUILD]: '⚙️',
  [StatusIcon.TEST]: '🧪',
  [StatusIcon.SHIP]: '🚀',
  [StatusIcon.SAVE]: '💾',
  [StatusIcon.THINK]: '🧠',
  [StatusIcon.MEMORY]: '🛡️',
  [StatusIcon.WRITE]: '✏️',
  [StatusIcon.CHECK]: '✔️',
  // Status indicators
  [StatusIcon.SUCCESS]: '✅',
  [StatusIcon.ERROR]: '❌',
  [StatusIcon.WARNING]: '⚠️',
  [StatusIcon.INFO]: '💡',
  [StatusIcon.LOADING]: '⏳',
};

/**
 * Get emoji for a status item based on icon or status level
 */
function getStatusEmoji(item: StatusItem): string {
  // If icon is specified, use its mapped emoji
  if (item.icon) {
    return ICON_TO_EMOJI[item.icon] || '💡';
  }
  // Fallback to status-level based emoji
  switch (item.status) {
    case 'success':
      return '✅';
    case 'error':
      return '❌';
    case 'warning':
      return '⚠️';
    case 'loading':
      return '⏳';
    case 'info':
    default:
      return '💡';
  }
}

/**
 * Compute the display status for a status item
 * - Loading items that are not last should show as success (completed)
 * - Loading items when there's an error should show as info
 */
function getDisplayStatus(
  item: StatusItem,
  isLast: boolean,
  hasError: boolean
): StatusLevel {
  if (item.status === 'loading') {
    if (!isLast) return 'success'; // Completed step
    if (hasError) return 'info'; // Don't show loading if there's an error
  }
  return item.status;
}

export function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === 'user';

  // Track expansion state for each status item with details
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});

  // Use structured statusItems if available, otherwise parse content for regular lines
  const statusItems = message.statusItems || [];
  const regularLines = message.content
    ? message.content.split('\n\n').filter((line) => line.trim())
    : [];

  // Check for validation errors in regular content (legacy support)
  const validationErrors = regularLines
    .map((line) => tryParseValidationError(line))
    .filter(Boolean);

  // Check if there's any error status
  const hasError = statusItems.some((item) => item.status === 'error');

  const toggleExpanded = (itemId: string) => {
    setExpandedItems((prev) => ({
      ...prev,
      [itemId]: !prev[itemId],
    }));
  };

  return (
    <div
      className={cn(
        'flex gap-3 items-start',
        isUser ? 'justify-end animate-slide-in-right' : 'justify-start animate-slide-in-left'
      )}
    >
      {!isUser && (
        <Avatar className="h-9 w-9 shadow-sm flex-shrink-0">
          <AvatarFallback className="bg-primary text-primary-foreground">
            <Bot className="h-5 w-5" />
          </AvatarFallback>
        </Avatar>
      )}
      <div className="flex-1 space-y-3 min-w-0">
        {!isUser ? (
          <div className="space-y-2">
            {/* Status messages from structured statusItems */}
            {statusItems.length > 0 && (
              <Card className="p-4 shadow-sm transition-shadow hover:shadow-md bg-card/50 backdrop-blur-sm">
                <div className="space-y-2">
                  {statusItems.map((item, idx) => {
                    const isLast = idx === statusItems.length - 1;
                    const displayStatus = getDisplayStatus(item, isLast, hasError);
                    const emoji = getStatusEmoji(item);
                    const itemId = item.id || `status-${idx}`;
                    const hasDetails = item.details && item.details.length > 0;

                    return (
                      <div key={itemId} className="space-y-1">
                        <div className="flex items-center gap-2 text-sm">
                          {displayStatus === 'loading' ? (
                            <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin text-blue-500" />
                          ) : (
                            <span className="flex-shrink-0">{emoji}</span>
                          )}
                          <span
                            className={cn(
                              displayStatus === 'success' && 'text-green-600 dark:text-green-400',
                              displayStatus === 'error' && 'text-red-600 dark:text-red-400',
                              displayStatus === 'warning' && 'text-yellow-600 dark:text-yellow-400',
                              displayStatus === 'loading' && 'text-blue-600 dark:text-blue-400'
                            )}
                          >
                            {item.message}
                          </span>
                        </div>
                        {hasDetails && (
                          <ProgressDetails
                            details={item.details!}
                            isExpanded={expandedItems[itemId] || false}
                            onToggle={() => toggleExpanded(itemId)}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}

            {/* Sandbox diff - code changes */}
            {message.sandboxDiff && (
              <SandboxDiffCard
                changes={message.sandboxDiff.changes}
                modifiedCount={message.sandboxDiff.modifiedCount}
                totalCount={message.sandboxDiff.totalCount}
              />
            )}

            {/* Q&A Answer (special formatted card) */}
            {message.isQAAnswer && message.content && (
              <QAAnswerCard answer={message.content} repoUrl={message.repoUrl} />
            )}

            {/* Validation errors (legacy support) */}
            {validationErrors.map((error, idx) =>
              error ? (
                <ValidationErrorCard
                  key={`validation-${idx}`}
                  title={error.data.title}
                  errors={error.data.errors}
                />
              ) : null
            )}

            {/* Regular messages (non-status content) - skip if it's a Q&A answer */}
            {!message.isQAAnswer &&
              regularLines
                .filter((line) => !tryParseValidationError(line))
                .map((line, idx) => (
                  <Card
                    key={idx}
                    className="p-4 shadow-sm transition-shadow hover:shadow-md bg-card/50 backdrop-blur-sm"
                  >
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">{line}</p>
                  </Card>
                ))}

            <p className="text-xs text-muted-foreground">
              {message.timestamp.toLocaleTimeString()}
            </p>
          </div>
        ) : (
          <Card className="p-4 shadow-sm transition-shadow hover:shadow-md bg-primary text-primary-foreground ml-auto max-w-[85%]">
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{message.content}</p>
            <p className="mt-2 text-xs text-primary-foreground/70">
              {message.timestamp.toLocaleTimeString()}
            </p>
          </Card>
        )}
        {message.prData && !isUser && (
          <PRCard
            title={message.prData.title}
            url={message.prData.url}
            description={message.prData.description}
            status={message.prData.status}
            message={message.prData.message}
          />
        )}
      </div>
      {isUser && (
        <Avatar className="h-9 w-9 shadow-sm flex-shrink-0">
          <AvatarFallback className="bg-secondary">
            <User className="h-5 w-5" />
          </AvatarFallback>
        </Avatar>
      )}
    </div>
  );
}
