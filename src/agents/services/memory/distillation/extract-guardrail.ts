/**
 * Extract a guardrail rule from a bug_fix episode.
 * Rule-based pattern matching (no LLM needed).
 */

import type { EpisodeDraft, GuardrailDraft } from '../types';

export function extractGuardrail(draft: EpisodeDraft): GuardrailDraft | null {
  if (draft.sessionType !== 'bug_fix') return null;

  const allText = `${draft.context} ${draft.outcome} ${draft.actions.join(' ')}`.toLowerCase();

  let rule: string;
  let reason: string;

  if (/missing|not found|undefined|null/.test(allText)) {
    const item = extractTerm(allText, /missing\s+(\w+)/i) ?? 'required item';
    rule = `Always verify ${item} is present before proceeding`;
    reason = `Missing ${item} caused issues`;
  } else if (/forgot|failed to|didn't|did not/.test(allText)) {
    const action = extractTerm(allText, /(?:forgot|failed)\s+to\s+(\w+\s*\w*)/i) ?? 'complete step';
    rule = `Remember to ${action} when making similar changes`;
    reason = `Forgetting this step caused the issue`;
  } else if (/wrong|incorrect|invalid/.test(allText)) {
    const item = extractTerm(allText, /(?:wrong|incorrect)\s+(\w+)/i) ?? 'configuration';
    rule = `Double-check ${item} values before applying changes`;
    reason = `Incorrect ${item} led to this problem`;
  } else if (/expired|timeout|stale/.test(allText)) {
    const item = extractTerm(allText, /(\w+)\s+(?:expired|timeout|stale)/i) ?? 'resource';
    rule = `Check ${item} expiry/validity when encountering related errors`;
    reason = `Expired ${item} was the root cause`;
  } else if (/permission|access|denied|unauthorized|401|403/.test(allText)) {
    rule = `Verify permissions and authentication when encountering access errors`;
    reason = `Permission or authentication issues caused this problem`;
  } else {
    rule = `After similar changes: ${draft.outcome.slice(0, 80)}`;
    reason = `Learned from resolving: ${draft.context.slice(0, 80)}`;
  }

  return {
    rule,
    reason,
    scope: 'repo',
    tags: [...draft.tags, 'guardrail'],
  };
}

function extractTerm(text: string, pattern: RegExp): string | null {
  const match = text.match(pattern);
  return match ? match[1].trim() : null;
}
