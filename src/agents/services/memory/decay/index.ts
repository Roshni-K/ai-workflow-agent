export { DECAY_RULES, type DecayRule } from './config';
export {
  calculateHealth,
  shouldDeprecate,
  shouldArchive,
  getDaysSince,
  getLastActivityDate,
  type ArtifactHealth,
} from './health';
export { detectConflicts, type ConflictResult } from './conflict-detector';
