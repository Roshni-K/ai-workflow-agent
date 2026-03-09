/**
 * Context Manager Service (v2)
 *
 * Functional API for building LLM context intelligently.
 * Uses deterministic retrieval pipelines per HLD specification.
 *
 * ARCHITECTURE:
 * - 5 exported functions (functional pattern)
 * - Each function takes IntentSpec and returns ContextBundle
 * - Deterministic retrieval: semantic search only in research phase
 * - Section-based prompt formatting (SYSTEM, TASK, CONTEXT, etc.)
 * - Applies context engineering principles: comprehensive, targeted, budget-aware
 * - No internal ReAct agent - direct service calls for predictable behavior
 *
 * Documentation:
 *   - API, architecture, configuration: /CONTEXT_SERVICE.md
 *   - v2 Migration guide: /CONTEXT_SERVICE_V2_MIGRATION.md
 */

// Main service functions
export {
  buildQAContext,
  buildResearchContext,
  buildPlanContext,
  buildImplementationContext,
  updateContextWithErrors,
  incorporateHumanFeedback,
} from './service';

// Types are available at @/types/contracts.js
// Import types directly from contracts to use canonical location:
// import type { ContextBundle, IntentSpec, ... } from '@/agents/types/contracts';
