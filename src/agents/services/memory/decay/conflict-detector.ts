/**
 * Pattern-Guardrail Conflict Detector
 *
 * Detects patterns that conflict with guardrails based on scope overlap,
 * shared tags, and semantic keyword analysis. Conflicting patterns should
 * be deprecated to avoid suggesting practices that violate guardrails.
 */

import type { MemoryArtifact } from '../types';

export interface ConflictResult {
  patternId: string;
  guardrailId: string;
  reason: string;
}

const CONFLICT_PAIRS: Array<{ patternRe: RegExp; guardrailRe: RegExp }> = [
  { patternRe: /\balways\b/i, guardrailRe: /\bnever\b|\bdo not\b|\bdon't\b/i },
  { patternRe: /\bnever\b/i, guardrailRe: /\balways\b|\bmust\b|\bshould\b/i },
  { patternRe: /\bskip\b/i, guardrailRe: /\balways\b|\bmust\b|\brequired\b/i },
];

function isSameScope(a: MemoryArtifact, b: MemoryArtifact): boolean {
  if (a.orgId !== b.orgId) return false;
  // If guardrail is org-scoped it applies everywhere in the org
  if (b.scope === 'org') return true;
  // Otherwise must share the same repo
  return a.repoId === b.repoId;
}

function hasSemanticConflict(pattern: MemoryArtifact, guardrail: MemoryArtifact): boolean {
  const patternText = pattern.content.toLowerCase();
  const guardrailText = guardrail.content.toLowerCase();

  for (const { patternRe, guardrailRe } of CONFLICT_PAIRS) {
    if (patternRe.test(patternText) && guardrailRe.test(guardrailText)) {
      return true;
    }
  }
  return false;
}

/**
 * Detect all pattern-guardrail conflicts.
 * Returns a list of conflicts where each pattern should be deprecated.
 */
export function detectConflicts(
  patterns: MemoryArtifact[],
  guardrails: MemoryArtifact[],
): ConflictResult[] {
  const conflicts: ConflictResult[] = [];

  for (const pattern of patterns) {
    for (const guardrail of guardrails) {
      if (!isSameScope(pattern, guardrail)) continue;

      // Require at least one shared tag (topical overlap)
      const sharedTags = pattern.tags.filter((t) => guardrail.tags.includes(t));
      if (sharedTags.length === 0) continue;

      // Skip if already known conflict
      if (pattern.conflictsWith.includes(guardrail.id)) continue;

      if (hasSemanticConflict(pattern, guardrail)) {
        conflicts.push({
          patternId: pattern.id,
          guardrailId: guardrail.id,
          reason: `Pattern conflicts with guardrail on tags [${sharedTags.join(', ')}]`,
        });
        break; // One conflict per pattern is enough to deprecate
      }
    }
  }

  return conflicts;
}
