/**
 * Progress Tracker
 *
 * Manages progress state and sends incremental updates to the UI.
 * Eliminates the need to send full progress arrays on every change.
 *
 * Engineering principles:
 * 1. Incremental updates - only send what changed
 * 2. Automatic duration tracking
 * 3. Type-safe operations
 * 4. Error handling built-in
 */

import type { RunnableConfig } from '@langchain/core/runnables';
import type { ProgressDetail, ProgressMetadata, StatusLevel } from '@/lib/types/messages';
import { StreamMessageType, StatusIcon } from '@/lib/types/messages';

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
 * Progress operation types for incremental updates
 */
export enum ProgressOperation {
  INIT = 'init',
  ADD = 'add',
  UPDATE = 'update',
  COMPLETE = 'complete',
  FAIL = 'fail',
}

/**
 * Incremental progress update message
 */
export interface ProgressUpdateMessage {
  type: StreamMessageType.STATUS;
  statusId: string;
  operation: ProgressOperation;
  status: StatusLevel;
  message: string;
  icon?: StatusIcon;
  detail?: ProgressDetail;
  detailId?: string;
  updates?: Partial<ProgressDetail>;
}

/** Generate a unique progress item ID */
function generateId(): string {
  return `progress_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
}

/**
 * Progress Tracker
 *
 * Usage:
 * ```typescript
 * const tracker = new ProgressTracker(config, 'research_123', 'Analyzing codebase', StatusIcon.ANALYZE);
 *
 * const searchId = tracker.start('Semantic search', { query: '...' });
 * // ... do work ...
 * tracker.complete(searchId, { documentsFound: 20 }, 2300);
 *
 * const rankId = tracker.start('Ranking snippets');
 * // ... do work ...
 * tracker.fail(rankId, { error: 'Timeout' }, 5000);
 * ```
 */
export class ProgressTracker {
  private writer: WriterFn | undefined;
  private statusId: string;
  private message: string;
  private icon: StatusIcon | undefined;
  private items: Map<string, { detail: ProgressDetail; startTime: number }> = new Map();

  constructor(
    config: RunnableConfig | undefined,
    statusId: string,
    message: string,
    icon?: StatusIcon
  ) {
    this.writer = getWriter(config);
    this.statusId = statusId;
    this.message = message;
    this.icon = icon;

    this.sendUpdate(ProgressOperation.INIT, 'loading');
  }

  /**
   * Start a new progress item
   * @returns The ID of the created item
   */
  start(message: string, metadata?: ProgressMetadata): string {
    const id = generateId();
    const detail: ProgressDetail = {
      id,
      message,
      timestamp: new Date().toISOString(),
      status: 'running',
      metadata,
    };

    this.items.set(id, { detail, startTime: Date.now() });
    this.sendUpdate(ProgressOperation.ADD, 'loading', { detail });

    return id;
  }

  /**
   * Update an existing progress item
   */
  update(id: string, updates: Partial<ProgressDetail>): void {
    const item = this.items.get(id);
    if (!item) {
      console.warn(`[ProgressTracker] Cannot update non-existent item: ${id}`);
      return;
    }

    item.detail = { ...item.detail, ...updates };
    this.sendUpdate(ProgressOperation.UPDATE, 'loading', { detailId: id, updates });
  }

  /**
   * Mark an item as completed
   */
  complete(id: string, metadata?: ProgressMetadata, duration?: number): void {
    this.finishItem(id, 'completed', ProgressOperation.COMPLETE, 'loading', metadata, duration);
  }

  /**
   * Mark an item as failed
   */
  fail(id: string, metadata?: ProgressMetadata, duration?: number): void {
    this.finishItem(id, 'failed', ProgressOperation.FAIL, 'error', metadata, duration);
  }

  /**
   * Start and immediately complete — useful for synchronous operations
   */
  addCompleted(message: string, metadata?: ProgressMetadata, duration: number = 0): void {
    const id = generateId();
    const detail: ProgressDetail = {
      id,
      message,
      timestamp: new Date().toISOString(),
      status: 'completed',
      metadata,
      duration,
    };

    this.items.set(id, { detail, startTime: Date.now() - duration });
    this.sendUpdate(ProgressOperation.ADD, 'loading', { detail });
  }

  /**
   * Get all progress details (for compatibility with old API)
   */
  getAllDetails(): ProgressDetail[] {
    return Array.from(this.items.values()).map((item) => item.detail);
  }

  /**
   * Shared logic for completing or failing an item
   */
  private finishItem(
    id: string,
    status: 'completed' | 'failed',
    operation: ProgressOperation,
    parentStatus: StatusLevel,
    metadata?: ProgressMetadata,
    duration?: number
  ): void {
    const item = this.items.get(id);
    if (!item) {
      console.warn(`[ProgressTracker] Cannot ${status} non-existent item: ${id}`);
      return;
    }

    const actualDuration = duration ?? Date.now() - item.startTime;
    const updates: Partial<ProgressDetail> = {
      status,
      duration: actualDuration,
      metadata: metadata ? { ...item.detail.metadata, ...metadata } : item.detail.metadata,
    };

    item.detail = { ...item.detail, ...updates };
    this.sendUpdate(operation, parentStatus, { detailId: id, updates });
  }

  /**
   * Send an incremental update to the UI
   */
  private sendUpdate(
    operation: ProgressOperation,
    status: StatusLevel,
    extra?: Pick<ProgressUpdateMessage, 'detail' | 'detailId' | 'updates'>
  ): void {
    if (!this.writer) return;
    this.writer({
      type: StreamMessageType.STATUS,
      statusId: this.statusId,
      operation,
      status,
      message: this.message,
      icon: this.icon,
      ...extra,
    });
  }
}
