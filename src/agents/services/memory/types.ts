/**
 * Memory Service Types
 *
 * Re-exports from shared contracts for convenience
 */

export type { IntentSpec, LTMEntry, BaseMessage } from '@/agents/types/contracts';
export type { ValidationResult } from '@/agents/types/contracts';

// ============ Memory Artifact Types ============

import { z } from 'zod';

export const ArtifactTypeSchema = z.enum(['episodic', 'pattern', 'guardrail', 'fact', 'preference']);
export type ArtifactType = z.infer<typeof ArtifactTypeSchema>;

export const MemoryScopeSchema = z.enum(['user', 'repo', 'org']);
export type MemoryScope = z.infer<typeof MemoryScopeSchema>;

export const MemoryStatusSchema = z.enum(['active', 'deprecated', 'archived']);
export type MemoryStatus = z.infer<typeof MemoryStatusSchema>;

export const MemorySourceSchema = z.enum(['auto', 'explicit', 'admin']);
export type MemorySource = z.infer<typeof MemorySourceSchema>;

export const EvidenceRefSchema = z.object({
  kind: z.enum(['pr', 'commit', 'file', 'url', 'test']),
  ref: z.string(),
});
export type EvidenceRef = z.infer<typeof EvidenceRefSchema>;

export const MemoryArtifactSchema = z.object({
  id: z.string(),
  type: ArtifactTypeSchema,
  scope: MemoryScopeSchema,
  ownerUserId: z.string().optional(),
  repoId: z.string().optional(),
  orgId: z.string(),
  title: z.string(),
  content: z.string(),
  tags: z.array(z.string()),
  evidence: z.array(EvidenceRefSchema),
  derivedFrom: z.array(z.string()),
  conflictsWith: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  validated: z.boolean(),
  successCount: z.number().int().min(0),
  lastUsedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  status: MemoryStatusSchema,
  source: MemorySourceSchema,
  embedding: z.array(z.number()).optional(),
});
export type MemoryArtifact = z.infer<typeof MemoryArtifactSchema>;

// ============ Candidate Types ============

export const FactCandidateSchema = z.object({
  id: z.string(),
  statement: z.string(),
  scope: MemoryScopeSchema,
  repoId: z.string().optional(),
  supportingSessions: z.array(z.string()),
  firstSeenAt: z.string(),
  promotedToFactId: z.string().nullable(),
  createdAt: z.string(),
});
export type FactCandidate = z.infer<typeof FactCandidateSchema>;

export const PatternProposalSchema = z.object({
  name: z.string(),
  template: z.string(),
  description: z.string(),
});
export type PatternProposal = z.infer<typeof PatternProposalSchema>;

export const PatternCandidateSchema = z.object({
  id: z.string(),
  supportingEpisodes: z.array(z.string()),
  proposal: PatternProposalSchema,
  validated: z.boolean(),
  createdAt: z.string(),
});
export type PatternCandidate = z.infer<typeof PatternCandidateSchema>;

// ============ Event Log ============

export interface MemoryEvent {
  id: string;
  eventType: string;
  payload: unknown;
  createdAt: string;
}

// ============ Retrieval Types ============

export interface ScoredArtifact {
  artifact: MemoryArtifact;
  score: number;
  reasons: string[];
}

export interface ArtifactFilters {
  type?: ArtifactType;
  scope?: MemoryScope;
  status?: MemoryStatus;
  repoId?: string;
  orgId?: string;
  ownerUserId?: string;
  tag?: string;
  limit?: number;
  offset?: number;
}

export interface RetrievalContext {
  userId?: string;
  repoId?: string;
  orgId: string;
  limit?: number;
  types?: ArtifactType[];
}

// ============ Distillation Types ============

export const SessionTypeSchema = z.enum(['bug_fix', 'feature', 'refactor', 'config', 'docs', 'other']);
export type SessionType = z.infer<typeof SessionTypeSchema>;

export const EpisodeDraftSchema = z.object({
  sessionType: SessionTypeSchema,
  summary: z.string(),
  context: z.string(),
  actions: z.array(z.string()),
  outcome: z.string(),
  filesInvolved: z.array(z.string()),
  learnings: z.array(z.string()),
  tags: z.array(z.string()),
  confidence: z.number().min(0).max(1),
});
export type EpisodeDraft = z.infer<typeof EpisodeDraftSchema>;

export const GuardrailDraftSchema = z.object({
  rule: z.string(),
  reason: z.string(),
  scope: MemoryScopeSchema,
  tags: z.array(z.string()),
});
export type GuardrailDraft = z.infer<typeof GuardrailDraftSchema>;
