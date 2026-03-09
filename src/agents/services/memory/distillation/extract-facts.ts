/**
 * Extract declarative facts from episode learnings.
 * Filters out action verbs — keeps "X uses Y" style statements.
 */

import type { EpisodeDraft } from '../types';

const ACTION_VERBS = /^(add|create|update|delete|fix|change|modify|implement|run|execute|call|install|remove|move)/i;

export function extractFacts(draft: EpisodeDraft): string[] {
  return draft.learnings.filter((learning) => {
    if (learning.length < 10) return false;
    if (ACTION_VERBS.test(learning.trim())) return false;
    return true;
  });
}
