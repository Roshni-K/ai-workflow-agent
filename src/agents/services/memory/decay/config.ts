/**
 * Decay Configuration
 *
 * Centralized rules for memory lifecycle management.
 * Each artifact type has a TTL for deprecation, archival, and a minimum
 * success count threshold that protects frequently-used memories.
 */

import type { ArtifactType } from '../types';

export interface DecayRule {
  /** Days of inactivity before status moves to 'deprecated' */
  deprecateAfterDays: number;
  /** Days of inactivity before status moves to 'archived' */
  archiveAfterDays: number;
  /** Minimum success count that protects a memory from decay */
  minSuccessCount: number;
}

export const DECAY_RULES: Record<ArtifactType, DecayRule> = {
  episodic: { deprecateAfterDays: 90, archiveAfterDays: 180, minSuccessCount: 1 },
  pattern: { deprecateAfterDays: 180, archiveAfterDays: 270, minSuccessCount: 2 },
  guardrail: { deprecateAfterDays: 365, archiveAfterDays: 455, minSuccessCount: 0 },
  fact: { deprecateAfterDays: 365, archiveAfterDays: 455, minSuccessCount: 0 },
  preference: { deprecateAfterDays: 365, archiveAfterDays: 455, minSuccessCount: 0 },
};
