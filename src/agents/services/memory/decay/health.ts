/**
 * Memory Health Calculator
 *
 * Computes health scores and decay eligibility for memory artifacts.
 * Health degrades linearly over time relative to archive TTL, with a
 * boost for frequently-used memories (high success count).
 */

import type { MemoryArtifact } from '../types';
import { DECAY_RULES } from './config';

export interface ArtifactHealth {
  /** Health percentage 0-100 */
  health: number;
  /** Days since last activity */
  daysSinceUse: number;
  /** Archive TTL for this type (days) */
  ttl: number;
  /** Whether the artifact is protected by success count */
  protected: boolean;
  /** Days until deprecation (null if already deprecated or protected) */
  willDeprecateIn: number | null;
  /** Days until archival (null if already archived or protected) */
  willArchiveIn: number | null;
}

/** Calculate days elapsed since a given ISO date string */
export function getDaysSince(dateStr: string): number {
  const date = new Date(dateStr);
  const now = new Date();
  return Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
}

/** Determine the last activity date for an artifact */
export function getLastActivityDate(artifact: MemoryArtifact): string {
  return artifact.lastUsedAt ?? artifact.updatedAt ?? artifact.createdAt;
}

/** Calculate full health profile for a memory artifact */
export function calculateHealth(artifact: MemoryArtifact): ArtifactHealth {
  const rule = DECAY_RULES[artifact.type];
  const lastActivity = getLastActivityDate(artifact);
  const daysSinceUse = getDaysSince(lastActivity);

  // Base health degrades linearly toward archive TTL
  const baseHealth = 100 - (daysSinceUse / rule.archiveAfterDays) * 100;

  // Success boost: +5 per use, max +20
  const successBoost = Math.min(20, artifact.successCount * 5);

  const health = Math.max(0, Math.min(100, Math.round(baseHealth + successBoost)));

  const isProtected = artifact.successCount >= rule.minSuccessCount && rule.minSuccessCount > 0;

  const daysToDeprecate = rule.deprecateAfterDays - daysSinceUse;
  const daysToArchive = rule.archiveAfterDays - daysSinceUse;

  return {
    health,
    daysSinceUse,
    ttl: rule.archiveAfterDays,
    protected: isProtected,
    willDeprecateIn: isProtected || daysToDeprecate <= 0 ? null : daysToDeprecate,
    willArchiveIn: isProtected || daysToArchive <= 0 ? null : daysToArchive,
  };
}

/**
 * Check if an artifact should be deprecated.
 * Dual criteria: past deprecation TTL AND below minimum success count.
 */
export function shouldDeprecate(artifact: MemoryArtifact): boolean {
  const rule = DECAY_RULES[artifact.type];
  const daysSinceUse = getDaysSince(getLastActivityDate(artifact));

  return daysSinceUse >= rule.deprecateAfterDays && artifact.successCount < rule.minSuccessCount;
}

/**
 * Check if an artifact should be archived.
 * Dual criteria: past archive TTL AND below minimum success count.
 */
export function shouldArchive(artifact: MemoryArtifact): boolean {
  const rule = DECAY_RULES[artifact.type];
  const daysSinceUse = getDaysSince(getLastActivityDate(artifact));

  return daysSinceUse >= rule.archiveAfterDays && artifact.successCount < rule.minSuccessCount;
}
