/**
 * Status Writer Utility
 *
 * Provides type-safe functions for sending structured status messages
 * from backend nodes to the frontend via config.writer.
 *
 * @example
 * ```typescript
 * import { writeLoading, writeSuccess, StatusIcon } from '@/agents/utils/status-writer';
 *
 * export async function researchNode(state: State, config: RunnableConfig) {
 *   writeLoading(config, 'Analyzing codebase...', StatusIcon.SEARCH);
 *   // ... do work
 *   writeSuccess(config, 'Research complete!');
 *   return { ... };
 * }
 * ```
 */

import type { RunnableConfig } from '@langchain/core/runnables';
import {
  StreamMessageType,
  StatusIcon,
  type StatusLevel,
} from '@/lib/types/messages';

// Re-export StatusIcon for convenience
export { StatusIcon };

/**
 * Writer function type from LangGraph config
 */
type WriterFn = (data: unknown) => void;

/**
 * Get the writer function from config safely
 */
function getWriter(config: RunnableConfig | undefined): WriterFn | undefined {
  return (config as { writer?: WriterFn } | undefined)?.writer;
}

/**
 * Send a structured status message to the frontend
 */
export function writeStatus(
  config: RunnableConfig | undefined,
  status: StatusLevel,
  message: string,
  icon?: StatusIcon
): void {
  const writer = getWriter(config);
  if (!writer) return;

  writer({
    type: StreamMessageType.STATUS,
    status,
    message,
    icon,
  });
}

/**
 * Send a loading/progress status message
 */
export function writeLoading(
  config: RunnableConfig | undefined,
  message: string,
  icon?: StatusIcon
): void {
  writeStatus(config, 'loading', message, icon);
}

/**
 * Send a success status message
 */
export function writeSuccess(
  config: RunnableConfig | undefined,
  message: string,
  icon?: StatusIcon
): void {
  writeStatus(config, 'success', message, icon);
}

/**
 * Send an error status message
 */
export function writeError(
  config: RunnableConfig | undefined,
  message: string,
  icon?: StatusIcon
): void {
  writeStatus(config, 'error', message, icon);
}

/**
 * Send a warning status message
 */
export function writeWarning(
  config: RunnableConfig | undefined,
  message: string,
  icon?: StatusIcon
): void {
  writeStatus(config, 'warning', message, icon);
}

/**
 * Send an info status message
 */
export function writeInfo(
  config: RunnableConfig | undefined,
  message: string,
  icon?: StatusIcon
): void {
  writeStatus(config, 'info', message, icon);
}

