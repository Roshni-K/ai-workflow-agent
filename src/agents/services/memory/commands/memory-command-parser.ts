/**
 * Memory Command Parser
 *
 * Detects and parses explicit memory commands from user messages.
 *
 * Save/Remember patterns:
 *   "save as fact: <statement>"
 *   "save this as fact: <statement>"
 *   "save as fact for <repo>: <statement>"
 *   "save as preference: <statement>"
 *   "save as guardrail: <statement>"
 *   "save as guardrail for org: <statement>"
 *   "save as pattern: <statement>"
 *   "save as episodic: <statement>"
 *   "remember as fact: <statement>"
 *   "remember this as guardrail for org: <statement>"
 *
 * Forget/Decay patterns:
 *   "forget memory <id>"
 *   "delete memory <id>"
 *   "remove memory <id>"
 *   "forget all deprecated"
 *   "archive deprecated memories"
 *   "run decay" / "run decay job" / "run memory decay"
 *   "show memory health" / "memory health" / "list decaying memories"
 */

import type { ArtifactType, MemoryScope } from '../types';

export interface MemoryCommand {
  type: ArtifactType;
  scope: MemoryScope;
  repoId?: string;
  statement: string;
  raw: string;
}

export type ForgetAction = 'forget' | 'archive-deprecated' | 'run-decay' | 'show-health';

export interface ForgetCommand {
  action: ForgetAction;
  targetId?: string;
  raw: string;
}

// Pattern: (save|remember) [this] [as] [a] <type> [for <scope>] : <statement>
const COMMAND_RE = /^(?:save|remember)(?:\s+this)?\s+(?:as\s+)?(?:a\s+)?(?:an\s+)?(fact|preference|guardrail|pattern|episodic)(?:\s+for\s+(\S+))?\s*:\s*(.+)/i;

// Forget patterns
const FORGET_BY_ID_RE = /^(?:forget|delete|remove)\s+memory\s+(\S+)/i;
const FORGET_DEPRECATED_RE = /^(?:forget|archive|delete|remove)\s+(?:all\s+)?deprecated\s+memor/i;
const RUN_DECAY_RE = /^run\s+(?:memory\s+)?decay(?:\s+job)?$/i;
const SHOW_HEALTH_RE = /^(?:show\s+memory\s+health|memory\s+health|list\s+decaying\s+memor|show\s+decaying\s+memor)/i;

export function parseMemoryCommand(message: string): MemoryCommand | null {
  const trimmed = message.trim();
  const match = trimmed.match(COMMAND_RE);
  if (!match) return null;

  const [, rawType, scopeOrRepo, statement] = match;
  if (!statement.trim()) return null;

  const type = rawType.toLowerCase() as ArtifactType;
  let scope: MemoryScope = 'repo';
  let repoId: string | undefined;

  if (type === 'preference') {
    scope = 'user';
  } else if (scopeOrRepo) {
    const lower = scopeOrRepo.toLowerCase();
    if (lower === 'org') {
      scope = 'org';
    } else {
      scope = 'repo';
      repoId = scopeOrRepo;
    }
  }

  return { type, scope, repoId, statement: statement.trim(), raw: trimmed };
}

export function parseForgetCommand(message: string): ForgetCommand | null {
  const trimmed = message.trim();

  // Forget specific memory by ID
  const idMatch = trimmed.match(FORGET_BY_ID_RE);
  if (idMatch) {
    return { action: 'forget', targetId: idMatch[1], raw: trimmed };
  }

  // Forget/archive all deprecated
  if (FORGET_DEPRECATED_RE.test(trimmed)) {
    return { action: 'archive-deprecated', raw: trimmed };
  }

  // Run decay job
  if (RUN_DECAY_RE.test(trimmed)) {
    return { action: 'run-decay', raw: trimmed };
  }

  // Show memory health
  if (SHOW_HEALTH_RE.test(trimmed)) {
    return { action: 'show-health', raw: trimmed };
  }

  return null;
}
