// STM Operations (Short-Term Memory)
export {
  appendMessage,
  logValidation,
  getConversationHistory,
  getErrorHistory,
  getStateHistory,
  deleteThread,
  type GraphInstance,
} from './stm';

// LTM Operations (Long-Term Memory)
export {
  recallSimilar,
  recallPatterns,
  storeSuccess,
  storeCorrection,
  searchByIntent,
  getStoreInstanceId,
} from './ltm';

// Persistent Memory (PostgreSQL-backed)
export { initializeDatabase } from './db/connection';
export { MemoryRepository } from './db/repository';
import { initializeDatabase } from './db/connection';
import { MemoryRepository } from './db/repository';

let _repository: MemoryRepository | null = null;
let _initPromise: Promise<void> | null = null;

export async function getRepository(): Promise<MemoryRepository> {
  if (!_repository) {
    if (!_initPromise) {
      _initPromise = initializeDatabase().catch((err) => {
        // Reset so next call retries instead of caching the rejection
        _initPromise = null;
        throw err;
      });
    }
    await _initPromise;
    _repository = new MemoryRepository();
  }
  return _repository;
}

// Shared Types
export type { IntentSpec, LTMEntry, BaseMessage, ValidationResult } from './types';
export type {
  MemoryArtifact,
  ArtifactType,
  MemoryScope,
  MemoryStatus,
  MemorySource,
  EvidenceRef,
  FactCandidate,
  PatternCandidate,
  ScoredArtifact,
  ArtifactFilters,
  RetrievalContext,
  EpisodeDraft,
  GuardrailDraft,
} from './types';
