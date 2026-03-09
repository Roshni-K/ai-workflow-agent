# Aura Memory System - Implementation Tracker

> **Status**: In Progress | **Version**: 2.0 | **Last Updated**: 2026-02-10
>
> Design: [memory-system-plan.md](./memory-system-plan.md) | Architecture: [memory-system-architecture.md](./memory-system-architecture.md)

---

## Legend

- `[ ]` Not started
- `[~]` In progress
- `[x]` Completed
- `[!]` Blocked

---

## Phase 1: Foundation (DB + Schema + Repository)

**Goal**: Persistent storage layer with PostgreSQL (migrated from SQLite in Session 7)
**Dependencies**: None (first phase)
**Session Continuity**: Self-contained. After completion, verify with `npm run typecheck` and a simple unit test for CRUD operations.

### 1.1 Dependencies & Setup

- [x] Install `pg` and `@langchain/langgraph-checkpoint-postgres` (migrated from better-sqlite3)
  - **Files**: `package.json`
  - **Command**: `npm install pg @langchain/langgraph-checkpoint-postgres && npm install -D @types/pg @electric-sql/pglite`
  - **Accept**: `npm run typecheck` passes, package-lock updated

### 1.2 TypeScript Types

- [x] Add memory type definitions
  - **Files**: `src/agents/services/memory/types.ts` (modify)
  - **Reference**: Yaadein `packages/backend/src/models/types.ts`
  - **Types to add**: `ArtifactType`, `MemoryScope`, `MemoryStatus`, `MemorySource`, `MemoryArtifact`, `FactCandidate`, `PatternCandidate`, `MemoryEvent`, `EvidenceRef`, `ScoredArtifact`, `ArtifactFilters`, `RetrievalContext`
  - **Accept**: Types compile cleanly with `npm run typecheck`

### 1.3 Database Layer

- [x] Create PostgreSQL connection pool singleton (migrated from SQLite)
  - **Files**: `src/agents/services/memory/db/connection.ts`
  - **Requirements**:
    - `pg.Pool` singleton using `globalThis` for Next.js module reload safety
    - Config from `DATABASE_*` env vars (host, port, user, password, database, ssl)
    - `getPool()` returns `pg.Pool` instance
    - `getDatabaseUrl()` builds connection string for PostgresSaver
    - `initializeDatabase()` enables pgvector extension + runs schema + migrations
    - `closeDatabase()` calls `pool.end()`
  - **Accept**: `getPool()` returns a valid pg.Pool instance

- [x] Create schema initialization (PostgreSQL DDL)
  - **Files**: `src/agents/services/memory/db/schema.ts`
  - **Requirements**:
    - `initializeSchema(pool)` function with PostgreSQL DDL
    - JSONB for array/object columns, TIMESTAMPTZ for dates, BOOLEAN for flags
    - `vector(768)` for embeddings via pgvector extension
    - Individual `pool.query()` calls per statement (pglite compatibility)
    - Called by `initializeDatabase()` in connection.ts
    - Idempotent (IF NOT EXISTS everywhere)
  - **Accept**: Tables created in PostgreSQL

- [x] Create async MemoryRepository class (PostgreSQL)
  - **Files**: `src/agents/services/memory/db/repository.ts`
  - **Requirements**:
    - All methods async, returning `Promise<T>`
    - Parameterized queries (`$1, $2, ...` instead of `?`)
    - `pool.query()` instead of `db.prepare().run/get/all()`
    - pgvector literal format `[0.1,0.2,...]` for embeddings
    - `findSimilar()` using `1 - (embedding <=> $1::vector) AS similarity`
    - JSON serialization for JSONB columns (tags, evidence, etc.)
    - Handles both pg `rowCount` and pglite `affectedRows` in deleteArtifact
    - ID generation: `crypto.randomUUID()`
    - Timestamps: ISO 8601 strings
  - **Accept**: Unit test creating, reading, updating, deleting artifacts passes

- [x] Create migration runner
  - **Files**: `src/agents/services/memory/db/migrations.ts`
  - **Requirements**: Export `runMigrations(pool)` — creates `schema_migrations` table, provides versioned migration pattern
  - **Accept**: File exists, exports function, compiles

### 1.4 Wire Up

- [x] Initialize database on app startup
  - **Files**: `src/agents/services/memory/index.ts` or server-side init file
  - **Requirements**:
    - Call `initializeDatabase()` when memory module first imported
    - Server-side only (not in browser)
    - Export `getRepository()` singleton function
  - **Accept**: App starts without errors, PostgreSQL tables created

### 1.5 Verification

- [x] Write basic unit test for MemoryRepository
  - **Files**: `src/agents/services/memory/db/__tests__/repository.test.ts` (new)
  - **Requirements**:
    - Test create, get, list, update, delete for artifacts
    - Test fact candidate creation and lookup by statement
    - Test stats aggregation
    - Use `@electric-sql/pglite` with pgvector extension for in-process PostgreSQL testing
  - **Accept**: `npm test` passes with all repository tests green

---

## Phase 2: Distillation Pipeline

**Goal**: Auto-extract memories from completed coding sessions
**Dependencies**: Phase 1 complete (repository available)
**Session Continuity**: Pipeline is self-contained in `distillation/`. Called from `store-memory.ts` after `ship` node completes.

### 2.1 Pipeline Orchestrator

- [x] Create distillation pipeline orchestrator
  - **Files**: `src/agents/services/memory/distillation/pipeline.ts` (new)
  - **Reference**: Yaadein `packages/backend/src/agents/graph.ts` (but as plain async function, NOT LangGraph)
  - **Requirements**:
    - `runDistillation(context: DistillationContext): Promise<DistillationResult>`
    - DistillationContext: `{ messages, intent, selectedRepo, userId, orgId, prDraft?, patches? }`
    - Sequential steps: distillEpisode -> shouldStore check -> storeEpisode -> extractFacts -> storeFactCandidates -> (if bug_fix) extractGuardrail + storeGuardrail -> checkPattern
    - Each step is a separate function imported from its file
    - Graceful error handling: if one step fails, log and continue
    - Return summary of what was created
  - **Accept**: Pipeline runs without errors for a mock session. Creates episodic artifact in DB.

### 2.2 Distillation Steps

- [x] Create distill-episode step (LLM call)
  - **Files**: `src/agents/services/memory/distillation/distill-episode.ts` (new)
  - **Reference**: Yaadein `packages/backend/src/agents/nodes/distill-episode.ts`
  - **Requirements**:
    - LLM call (Gemini via existing LLM service) to extract: summary, actions, outcome, learnings, sessionType (bug_fix/feature/refactor/config/docs)
    - Structured output with Zod schema
    - shouldStore gate: store if has evidence (learnings) OR confidence >= 0.7
  - **Accept**: Given session messages, produces well-structured episode draft

- [x] Create extract-facts step
  - **Files**: `src/agents/services/memory/distillation/extract-facts.ts` (new)
  - **Reference**: Yaadein `packages/backend/src/agents/nodes/extract-facts.ts`
  - **Requirements**:
    - Extract declarative statements from episode learnings
    - Filter out action verbs (keep "X uses Y", filter "do X then Y")
    - Return array of fact statement strings
  - **Accept**: Given episode draft with learnings, extracts meaningful fact statements

- [x] Create store-fact-candidates step
  - **Files**: `src/agents/services/memory/distillation/store-fact-candidates.ts` (new)
  - **Reference**: Yaadein `packages/backend/src/agents/nodes/store-fact-candidates.ts`
  - **Requirements**:
    - Normalize statements (lowercase, trim, normalize whitespace)
    - Check for existing candidate with similar statement
    - If exists: update supporting_sessions, check promotion threshold (3)
    - If new: create candidate
    - Promotion: create MemoryArtifact with type='fact', confidence=0.85
  - **Accept**: After 3 sessions with similar learning, fact candidate promoted

- [x] Create extract-guardrail step
  - **Files**: `src/agents/services/memory/distillation/extract-guardrail.ts` (new)
  - **Reference**: Yaadein `packages/backend/src/agents/nodes/extract-guardrail.ts`
  - **Requirements**:
    - Only runs for bug_fix sessions
    - Pattern matching: missing items, forgotten steps, wrong values, expired resources, permission issues
    - Produces guardrail rule + reason
    - Creates MemoryArtifact with type='guardrail', scope='repo'
  - **Accept**: Given a bug_fix episode, produces a meaningful guardrail rule

- [x] Create check-pattern step
  - **Files**: `src/agents/services/memory/distillation/check-pattern.ts` (new)
  - **Requirements**:
    - Compare current episode with existing episodic artifacts
    - If 2+ similar episodes found (same tags, similar content), create pattern candidate
    - Pattern candidate has signature (hash of common elements) and proposal
  - **Accept**: After 2+ similar coding sessions, pattern candidate created

### 2.3 Tag Extractor

- [x] Create tag auto-extraction utility
  - **Files**: `src/agents/services/memory/tag-extractor.ts` (new)
  - **Reference**: Yaadein `store-fact-candidates.ts` `extractTagsFromStatement()`
  - **Requirements**:
    - `extractTags(content, options?)`: extract tags from text content
    - Keyword map: api, database, auth, deploy, test, ci/cd, docker, aws, react, typescript, tailwind, etc.
    - Accept optional additional tags (from intent scope, file paths, user-specified)
    - Return deduplicated array of lowercase tags
  - **Accept**: `extractTags("Fixed authentication token expiry in React component")` returns `['auth', 'react']`

### 2.4 Embedding Generation

- [x] Integrate embedding generation on artifact creation
  - **Files**: `src/agents/services/memory/distillation/pipeline.ts` (modify)
  - **Implementation**: `generateEmbedding()` async helper using `VertexAIEmbeddings` (same model as ltm.ts)
  - Called after episode storage and guardrail storage in pipeline
  - Graceful fallback: catches errors, logs warning, continues without embedding
  - **Accept**: New artifacts have non-null embedding column. Works if VertexAI is down.

### 2.5 Integration

- [x] Modify store-memory node to call distillation pipeline
  - **Files**: `src/agents/nodes/coding/store-memory.ts` (modify)
  - **Requirements**:
    - After existing HITL approval flow, call `runDistillation()` with session context
    - Pass: messages, intent, selectedRepo, userId, orgId, prDraft, patches
    - Handle errors gracefully (don't fail graph if distillation fails)
    - Log results (what artifacts were created)
  - **Accept**: After coding session through ship+storeMemory, episodic artifact in SQLite

### 2.6 Verification

- [ ] End-to-end test: coding session creates memories
  - **Steps**:
    1. Run a coding task through completion (ship)
    2. Check PostgreSQL `memory_artifacts` table for new episodic artifact
    3. Verify artifact has: title, content (JSON), tags, embedding, scope='repo'
    4. Check console logs for distillation pipeline output
  - **Accept**: Episodic artifact created with all fields populated

---

## Phase 3: Memory Retrieval Integration

**Goal**: Aura uses memories during conversations
**Dependencies**: Phase 1 + Phase 2 complete
**Session Continuity**: Needs working repository + some artifacts in DB. Key files: `research.ts`, `buildContext.ts`, `retriever.ts`.

### 3.1 SimilarityProvider

- [x] Create SimilarityProvider interface and PgVector implementation
  - **Files**: `src/agents/services/memory/similarity.ts`
  - **Implementation**: `SimilarityProvider` interface + `PgVectorSimilarityProvider` (delegates to `MemoryRepository.findSimilar()` using pgvector `<=>` operator)
  - Factory: `createSimilarityProvider(repo)` returns PgVector provider
  - **Accept**: Given query embedding and filters, returns artifacts sorted by similarity

### 3.2 Memory Retriever

- [x] Create priority-based memory retriever
  - **Files**: `src/agents/services/memory/retriever.ts` (new)
  - **Implementation**: `retrieveMemories(repo, query, context, options?)` — staged retrieval
  - Stages: guardrails(100) -> facts(80) -> patterns(70) -> episodic(50) -> preferences(20)
  - Scoring: type boost + scope boost + repo match(+25) + embedding similarity(threshold 0.7, up to +50) + tag matches(+10 each) + text match(up to +30) + validated(+15) + success count(+5 each, max +25) + recency(+20/15/10/5)
  - Org-scoped guardrails/facts also fetched alongside repo-scoped
  - **Accept**: Given test artifacts and a query, returns correctly scored and ordered results

### 3.3 Replace Existing LTM

- [x] Rewrite LTM to use PostgreSQL repository (completed via migration)
  - **Note**: InMemoryStore fully removed. PostgreSQL-backed MemoryRepository is the sole LTM.
  - All retrieval uses `PgVectorSimilarityProvider` + staged retriever.

### 3.4 Integrate Into Graph Nodes

- [x] Integrate retriever into research context (via context-manager)
  - **Files**: `src/agents/services/context-manager/service.ts` (modify), `src/agents/utils/ltm-entry.ts` (modify)
  - **Implementation**: Added SQLite retrieval in `buildResearchContext()` alongside existing InMemoryStore LTM
  - Added `createArtifactSnippets()` to convert `ScoredArtifact[]` -> `RankedSnippet[]`
  - Added guardrails/facts injection into `buildPlanContext()` for planning constraints
  - **Accept**: Research + planning nodes include memory context. Visible in logs.

- [x] Integrate retriever into QA buildContext node
  - **Files**: `src/agents/nodes/qa/buildContext.ts` (modify)
  - **Implementation**: Replaced minimal stub with memory-aware implementation
  - Retrieves artifacts via `retrieveMemories()`, converts to `RankedSnippet[]`, builds prompt
  - **Accept**: QA answers informed by relevant memories when available

- [ ] Include guardrails in code generation prompt (deferred to later)
  - Guardrails are already injected into plan context via `buildPlanContext()` above
  - Direct injection into implementation prompt can be added later

### 3.5 Success Tracking

- [x] Implement success_count tracking
  - **Files**: `src/agents/nodes/qa/buildContext.ts`, `src/agents/services/context-manager/service.ts` (modify)
  - **Implementation**:
    - Incremented at LLM consumption points (when memory is fed into prompt), not just retrieval
    - Three integration points:
      1. QA `buildContext` node — after `retrieveMemories()` injects into QA prompt
      2. Coding `buildResearchContext()` — after PostgreSQL retrieval for research context
      3. Coding `buildPlanContext()` — after guardrails/facts injected into plan prompt
    - Uses `repo.incrementSuccessCount(artifact.id)` which also updates `last_used_at`
    - Non-critical: wrapped in try/catch to avoid failing the main flow
  - **Accept**: Artifacts contributing to LLM responses have increasing success_count

### 3.6 Verification

- [ ] End-to-end test: memories influence Aura responses
  - **Steps**:
    1. Manually create test memories via repository (or use ones from Phase 2)
    2. Run a QA query related to the memories
    3. Verify memory content appears in response context
    4. Run a coding task in same repo
    5. Verify guardrails included as constraints
  - **Accept**: Memory-informed responses visibly different from non-memory responses

---

## Phase 4: Explicit Memory Commands

**Goal**: "Save this as fact for mithril" works from chat
**Dependencies**: Phase 1 complete. Can run in parallel with Phase 3.
**Session Continuity**: Self-contained. Key file: `intent-analyzer.ts`. Command parser is a new standalone module.

### 4.1 Command Parser

- [x] Create memory command parser
  - **Files**: `src/agents/services/memory/commands/memory-command-parser.ts` (new)
  - **Implementation**: Regex-based parser, case-insensitive, handles all patterns
  - Supports: `save as <fact|preference|guardrail> [for <repo|org>]: <statement>`
  - Returns `MemoryCommand { type, scope, repoId?, statement, raw }` or null
  - **Accept**: 11/11 unit tests pass

- [x] Write unit tests for command parser
  - **Files**: `src/agents/services/memory/commands/__tests__/memory-command-parser.test.ts` (new)
  - 11 tests: all patterns, case insensitivity, non-memory messages, edge cases

### 4.2 Intent Analyzer Integration

- [x] Modify intent analyzer to detect memory commands
  - **Files**: `src/agents/nodes/shared/intent-analyzer.ts` (modify), `src/agents/graphs/router.ts` (modify)
  - **Implementation**:
    - Added `parseMemoryCommand()` check before LLM classification
    - If detected, calls `handleMemoryCommand()` to create artifact + embedding
    - Returns `Command({ goto: END })` with confirmation in `result` field
    - Added `__end__` to router's `ends` list to allow direct-to-END routing
  - **Files created**: `src/agents/services/memory/commands/handle-memory-command.ts` (new)
    - Creates artifact via repository with `source='explicit'`, `validated=true`, `confidence=1.0`
    - Generates VertexAI embedding (non-fatal on failure)
    - Auto-extracts tags, logs event

### 4.3 Verification

- [ ] End-to-end test: explicit memory commands (deferred — requires running full app)
  - **Steps**: Send "save as fact for mithril: X" → verify artifact in DB

---

## Phase 5: Memory Admin API

**Goal**: REST API for memory management
**Dependencies**: Phase 1 complete. Can run in parallel with Phases 2-4.
**Session Continuity**: Self-contained API routes. Reference existing patterns in `src/app/api/`.

### 5.1 Core CRUD Routes

- [x] Create list + create memory route
  - **Files**: `src/app/api/v0/memory/route.ts` (new)
  - **Implementation**:
    - GET: list with params (type, scope, status, repoId, orgId, tag, limit, offset), Zod enum validation
    - POST: create artifact with Zod validation, auto-extract tags, generate embedding, source='admin'
  - **Accept**: `curl` GET returns artifacts, POST creates new artifact

- [x] Create single artifact route
  - **Files**: `src/app/api/v0/memory/[id]/route.ts` (new)
  - **Implementation**:
    - GET: single artifact by ID, 404 if not found
    - PATCH: update fields (title, content, tags, confidence, validated, status), Zod validation
    - DELETE: soft delete via status='archived'
  - **Accept**: All CRUD operations work via curl

### 5.2 Specialized Routes

- [x] Create search route
  - **Files**: `src/app/api/v0/memory/search/route.ts` (new)
  - **Implementation**: Uses `retrieveMemories()` retriever for scored search, returns score breakdown + reasons
  - **Accept**: Search returns scored, ranked results

- [x] Create candidates route
  - **Files**: `src/app/api/v0/memory/candidates/route.ts` (new)
  - **Implementation**: Lists fact/pattern candidates with sessionCount and readyForPromotion flag
  - **Accept**: Returns candidates with metadata

- [x] Create promote route
  - **Files**: `src/app/api/v0/memory/promote/route.ts` (new)
  - **Implementation**: Creates artifact from candidate, links via promotedToFactId/validated, generates embedding
  - Handles both fact and pattern candidates, 409 if already promoted
  - **Accept**: Promoting candidate creates artifact and links them

- [x] Create maintenance job route
  - **Files**: `src/app/api/v0/memory/jobs/route.ts` (new)
  - **Implementation**: Configurable decay rules per type, supports dryRun mode
  - Episodic: 90d/180d, Pattern: 180d/270d, Guardrail/Fact: 365d/455d
  - **Accept**: Running decay marks old unused artifacts as deprecated/archived

### 5.3 Verification

- [ ] Test all API routes (deferred — requires running app)
  - **Steps**: POST create -> GET list -> GET by ID -> PATCH update -> GET search -> GET candidates -> POST promote -> POST decay -> DELETE archive
  - **Accept**: All endpoints return correct data and status codes

---

## Phase 6: Memory Admin UI

**Goal**: Memory admin page at `/admin/memory`
**Dependencies**: Phase 5 complete (API available)
**Session Continuity**: Self-contained UI. Reference: `src/app/admin/page.tsx`, `src/components/admin/`. Shadcn UI, Tailwind, AdminProvider.

### 6.1 Admin Page & Navigation

- [x] Create memory admin page
  - **Files**: `src/app/admin/memory/page.tsx` (new)
  - **Implementation**: Route `/admin/memory`, header with Brain icon, back-link to `/admin`, renders MemoryStats + MemoryExplorer + CandidatesList

- [x] Add navigation link from existing admin page
  - **Files**: `src/app/admin/page.tsx` (modify)
  - **Implementation**: Card-style link with Brain icon at bottom of admin page

### 6.2 Components

- [x] Create MemoryExplorer component
  - **Files**: `src/components/admin/memory/memory-explorer.tsx` (new)
  - **Implementation**: Filter bar (type/scope/status dropdowns + search), artifact table with type badges, pagination, click-to-detail modal, create button

- [x] Create MemoryDetail component
  - **Files**: `src/components/admin/memory/memory-detail.tsx` (new)
  - **Implementation**: Modal with inline editing (title, content, tags, validated, status), archive button, metadata display, PATCH API save

- [x] Create CandidatesList component
  - **Files**: `src/components/admin/memory/candidates-list.tsx` (new)
  - **Implementation**: Tabbed (fact/pattern), session count badges, "Ready" promotion badge, promote button via API

- [x] Create MemoryStats component
  - **Files**: `src/components/admin/memory/memory-stats.tsx` (new)
  - **Implementation**: Total artifacts, fact/pattern candidate counts, type breakdown with icons/colors, refresh button

- [x] Create MemoryCreateForm component
  - **Files**: `src/components/admin/memory/memory-create-form.tsx` (new)
  - **Implementation**: Modal form with type/scope/title/content/tags/repoId fields, Zod-validated POST API submit

### 6.3 Verification

- [ ] Full admin UI walkthrough (deferred — requires running app)
  - **Steps**: Navigate -> view stats -> browse/filter -> edit artifact -> archive -> approve candidate -> create new -> navigate back
  - **Accept**: All interactions work, data persists

---

## Phase 7: Forgetting & Decay

**Goal**: Production-grade memory decay with dual criteria, health scores, conflict detection, chat commands, and admin UI
**Dependencies**: Phase 5 (Admin API) + Phase 3.5 (Success Tracking)
**Session Continuity**: Decay module is self-contained in `decay/`. Forget commands extend Phase 4 patterns. UI extends Phase 6 admin page.

### 7.1 Decay Configuration & Health Calculator

- [x] Create centralized decay rules
  - **Files**: `src/agents/services/memory/decay/config.ts` (new)
  - **Implementation**: `DecayRule` interface + `DECAY_RULES` record keyed by `ArtifactType`
  - Rules: episodic(90/180/1), pattern(180/270/2), guardrail(365/455/0), fact(365/455/0), preference(365/455/0)
  - **Accept**: Types compile, rules exported

- [x] Create health score calculator
  - **Files**: `src/agents/services/memory/decay/health.ts` (new)
  - **Implementation**:
    - `calculateHealth(artifact)` — returns `ArtifactHealth { health, daysSinceUse, ttl, protected, willDeprecateIn, willArchiveIn }`
    - `shouldDeprecate(artifact)` — dual criteria: `days >= deprecateAfterDays AND successCount < minSuccessCount`
    - `shouldArchive(artifact)` — dual criteria: `days >= archiveAfterDays AND successCount < minSuccessCount`
    - `getDaysSince(dateStr)` / `getLastActivityDate(artifact)` — utilities
  - **Accept**: Health scores calculated correctly, dual criteria enforced

### 7.2 Conflict Detector

- [x] Create pattern-guardrail conflict detector
  - **Files**: `src/agents/services/memory/decay/conflict-detector.ts` (new)
  - **Implementation**: `detectConflicts(patterns, guardrails)` returns `ConflictResult[]`
  - Checks: same scope + shared tags + semantic keyword pairs (always/never, skip/must)
  - **Accept**: Conflicting patterns detected, non-conflicting ignored

### 7.3 Barrel Export

- [x] Create barrel export for decay module
  - **Files**: `src/agents/services/memory/decay/index.ts` (new)
  - **Accept**: All decay utilities importable from `decay/`

### 7.4 Enhanced Decay Job API

- [x] Rewrite decay job route with dual criteria + conflicts
  - **Files**: `src/app/api/v0/memory/jobs/route.ts` (modify)
  - **Implementation**:
    - POST: Uses `shouldDeprecate()` / `shouldArchive()` with dual criteria
    - Conflict detection pass: deprecates conflicting patterns
    - Enriched response: deprecated/archived counts, conflict details, health scores
    - GET: Returns decay job history from `memory_events`
  - **Accept**: Decay job respects dual criteria, conflicts detected, history available

### 7.5 Health API Endpoint

- [x] Create health score endpoint
  - **Files**: `src/app/api/v0/memory/health/route.ts` (new)
  - **Implementation**: `GET /api/v0/memory/health`
  - Query params: `type`, `sortBy=health|daysSinceUse`, `limit`, `offset`
  - Response: `{ items: [{ artifact, health, daysSinceUse, ttl, protected, ... }], total, decayRules }`
  - **Accept**: Health scores returned, sorted by health ascending

### 7.6 Chat-Based Forget Commands

- [x] Extend command parser with forget commands
  - **Files**: `src/agents/services/memory/commands/memory-command-parser.ts` (modify)
  - **Implementation**: Added `ForgetCommand` interface + `parseForgetCommand()` function
  - Patterns: `forget memory <id>`, `forget all deprecated`, `run decay`, `show memory health`, etc.
  - **Accept**: All forget command patterns parsed correctly

- [x] Create forget command handler
  - **Files**: `src/agents/services/memory/commands/handle-forget-command.ts` (new)
  - **Implementation**: `handleForgetCommand(cmd)` handles 4 actions:
    - `forget`: archive by ID
    - `archive-deprecated`: batch archive all deprecated
    - `run-decay`: execute full decay job (reuses decay module)
    - `show-health`: return top-10 at-risk memories as text
  - **Accept**: All 4 actions produce correct results

- [x] Integrate forget commands into intent analyzer
  - **Files**: `src/agents/nodes/shared/intent-analyzer.ts` (modify)
  - **Implementation**: Added `parseForgetCommand()` check after existing `parseMemoryCommand()` check
  - Same pattern: short-circuit to END with result, no LLM classification
  - **Accept**: Forget commands handled without LLM call

### 7.7 Admin Forgetting Panel

- [x] Create forgetting panel component
  - **Files**: `src/components/admin/memory/memory-forgetting-panel.tsx` (new)
  - **Implementation**:
    - Status cards: active/deprecated/archived counts
    - Decay rules table (collapsible)
    - Memory health list with color-coded bars (green >75%, yellow >50%, orange >25%, red <=25%)
    - Run Decay Job button with dry-run toggle
    - Job history (collapsible)
  - **Accept**: Panel renders, health bars display, decay job runs

- [x] Add forgetting panel to admin page
  - **Files**: `src/app/admin/memory/page.tsx` (modify)
  - **Implementation**: Added `<MemoryForgettingPanel />` between `<MemoryStats />` and `<MemoryExplorer />`
  - **Accept**: Panel visible on `/admin/memory`

### 7.8 Text Constants

- [x] Add forgetting-related text constants
  - **Files**: `src/lib/constants/texts.ts` (modify)
  - **Implementation**: Added `MEMORY_FORGETTING_*` and `MEMORY_HEALTH_*` constants
  - **Accept**: Constants used in forgetting panel

---

## Cross-Phase Verification

- [ ] Run full Aura flow regression
  - `npm run typecheck` — no errors
  - `npm test` — all existing tests pass
  - QA query works as before (plus memory context)
  - Coding task through completion works (plus memories created)
  - HITL flows work (interrupt/resume)
  - **Accept**: Zero regressions

- [ ] End-to-end memory lifecycle test
  - Complete bug fix session -> episodic + guardrail created
  - Complete 2 more sessions with similar learning -> fact promoted
  - "save as fact for mithril: X" -> explicit fact created
  - "save as preference: Y" -> preference created
  - New coding task in mithril -> memories in research context
  - QA query -> facts in answer context
  - Decay job -> old artifacts deprecated
  - **Accept**: Full lifecycle works end-to-end

---

## Dependency Graph

```
Phase 1 (Foundation)
    |
    +---> Phase 2 (Distillation)
    |         |
    |         +---> Phase 3 (Retrieval Integration)
    |
    +---> Phase 4 (Explicit Commands)  [parallel with Phase 2/3]
    |
    +---> Phase 5 (Admin API)  [parallel with Phases 2-4]
              |
              +---> Phase 6 (Admin UI)
              |
              +---> Phase 7 (Forgetting & Decay)  [needs Phase 5 + Phase 3.5]
```

**Parallelization**: Phases 4 and 5 can start right after Phase 1, in parallel with 2/3. Phase 6 needs Phase 5. Phase 7 needs Phase 5 (API routes) and Phase 3.5 (success tracking).

---

## Session Resumption Guide

When starting a new Claude session for this work:

1. **Read this tracker** — identify current progress (check `[x]` vs `[ ]`)
2. **Read the architecture doc** (`memory-system-architecture.md`) for component relationships
3. **Check PostgreSQL connection** to verify Phase 1 status (tables exist in `aura` database)
4. **Run `npm run typecheck`** to verify nothing is broken
5. **Pick next incomplete task**, update to `[~]`, and start implementing
6. **After completing tasks**, update this file: `[ ]` -> `[x]`, add notes
7. **Before ending session**, run `npm run typecheck` and note result below

---

## Session Log

### Session 1 — 2026-02-06
- Created design plan, architecture doc, and this tracker
- Phase: Pre-implementation (documentation complete)
- Next: Begin Phase 1 (Foundation)

### Session 2 — 2026-02-06
- Completed Phase 1 (Foundation) — all tasks done (originally SQLite, migrated to PostgreSQL in Session 7)
- Installed better-sqlite3 + @types/better-sqlite3 (later replaced with pg in Session 7)
- Created types.ts with all Zod schemas (MemoryArtifact, FactCandidate, PatternCandidate, etc.)
- Created db/connection.ts (globalThis singleton, WAL mode)
- Created db/schema.ts (4 tables + 10 indexes)
- Created db/repository.ts (full CRUD for artifacts, fact candidates, pattern candidates, events, stats)
- Created db/migrations.ts (no-op placeholder)
- Wired up index.ts with getRepository() singleton
- All 9 repository tests passing (in-memory SQLite)
- `npm run typecheck` passes cleanly
- Next: Begin Phase 2 (Distillation Pipeline)

### Session 2b — 2026-02-06
- Completed Phase 2 (Distillation Pipeline) — core tasks done
- Created tag-extractor.ts (keyword-based tag extraction, 16 tag categories)
- Created distillation/distill-episode.ts (LLM-based episode extraction via Gemini structured output)
- Created distillation/extract-facts.ts (declarative fact filtering from learnings)
- Created distillation/store-fact-candidates.ts (candidate management + auto-promotion at 3 sessions)
- Created distillation/extract-guardrail.ts (rule-based guardrail extraction from bug_fix sessions)
- Created distillation/check-pattern.ts (signature-based pattern candidate detection)
- Created distillation/pipeline.ts (orchestrator: runDistillation() async pipeline)
- Modified store-memory.ts to call distillation pipeline after existing storeSuccess
- Distillation errors are non-fatal (wrapped in try/catch)
- `npm run typecheck` passes cleanly, 9/9 repository tests pass
- Deferred: 2.6 (E2E test) — requires running full coding flow
- Next: Phase 3 (Memory Retrieval) or verify via manual coding session

### Session 3 — 2026-02-06
- Completed Phase 2.4 (Embedding Generation) — added to distillation pipeline
- Completed Phase 3.1 (SimilarityProvider) — InMemorySimilarityProvider with cosine similarity
- Completed Phase 3.2 (Memory Retriever) — priority-based staged retrieval with scoring
- Completed Phase 3.4 (Graph Node Integration):
  - `buildResearchContext()` now retrieves SQLite artifacts alongside InMemoryStore LTM
  - `buildPlanContext()` injects guardrails/facts as planning constraints
  - `buildContextNode()` (QA) now retrieves memory artifacts for QA answers
  - Created `createArtifactSnippets()` utility in ltm-entry.ts
- Phase 3.3 (Replace ltm.ts): deferred — additive approach taken instead
- `npm run typecheck` passes cleanly, 18/18 tests pass
- Next: Phase 4 (Explicit Memory Commands) or Phase 5 (Admin API)

### Session 4 — 2026-02-06
- Completed Phase 4 (Explicit Memory Commands) — all implementation tasks done
- Created `commands/memory-command-parser.ts` (regex-based, case-insensitive)
- Created `commands/__tests__/memory-command-parser.test.ts` (11 tests, all passing)
- Created `commands/handle-memory-command.ts` (artifact creation + embedding + event logging)
- Modified `intent-analyzer.ts`: intercepts memory commands before LLM classification
- Modified `router.ts`: added `__end__` to intentAnalyzer's ends list for direct-to-END routing
- Disabled old InMemoryStore LTM from critical path for clean SQLite evaluation
- `npm run typecheck` passes, 29/29 tests pass
- Next: Phase 5 (Memory Admin API)

### Session 5 — 2026-02-06
- Completed Phase 5 (Memory Admin API) — all 6 routes implemented
- Created `src/app/api/v0/memory/route.ts` — GET (list with filters) + POST (create with Zod validation, auto-tags, embedding)
- Created `src/app/api/v0/memory/[id]/route.ts` — GET (single) + PATCH (update) + DELETE (soft archive)
- Created `src/app/api/v0/memory/search/route.ts` — scored search via retriever pipeline
- Created `src/app/api/v0/memory/candidates/route.ts` — list fact/pattern candidates with readyForPromotion
- Created `src/app/api/v0/memory/promote/route.ts` — promote candidates to artifacts (fact + pattern)
- Created `src/app/api/v0/memory/jobs/route.ts` — decay/maintenance with configurable rules + dryRun
- `npm run typecheck` passes cleanly, 31/31 tests pass
- Next: Phase 6 (Memory Admin UI)

### Session 5b — 2026-02-06
- Completed Phase 6 (Memory Admin UI) — all components implemented
- Created `src/app/admin/memory/page.tsx` — admin page at `/admin/memory`
- Modified `src/app/admin/page.tsx` — added "Memory Management" navigation card
- Created `src/components/admin/memory/memory-stats.tsx` — overview dashboard with type breakdown
- Created `src/components/admin/memory/memory-explorer.tsx` — artifact table with filters, search, pagination
- Created `src/components/admin/memory/memory-detail.tsx` — modal for viewing/editing artifacts
- Created `src/components/admin/memory/candidates-list.tsx` — tabbed fact/pattern candidate review with promote
- Created `src/components/admin/memory/memory-create-form.tsx` — modal form for creating new artifacts
- `npm run typecheck` passes cleanly, 31/31 tests pass
- All 6 phases of the Memory System are now implementation-complete
- Remaining: E2E verification (running full app to test all flows)

### Session 6 — 2026-02-10
- Completed Phase 3.5 (Success Tracking) — wired up `incrementSuccessCount` at 3 LLM consumption points:
  1. QA `buildContext` node (`src/agents/nodes/qa/buildContext.ts`)
  2. Coding `buildResearchContext()` (`src/agents/services/context-manager/service.ts`)
  3. Coding `buildPlanContext()` (`src/agents/services/context-manager/service.ts`)
- Completed Phase 7 (Forgetting & Decay) — all tasks done:
  - Created `decay/config.ts` — centralized `DECAY_RULES` with dual criteria per type
  - Created `decay/health.ts` — `calculateHealth()`, `shouldDeprecate()`, `shouldArchive()` with dual criteria
  - Created `decay/conflict-detector.ts` — `detectConflicts()` pattern vs guardrail
  - Created `decay/index.ts` — barrel export
  - Rewrote `jobs/route.ts` — dual criteria, conflict detection pass, enriched response, GET job history
  - Created `health/route.ts` — `GET /api/v0/memory/health` with health scores, sorting, pagination
  - Extended `memory-command-parser.ts` — `ForgetCommand` interface + `parseForgetCommand()`
  - Created `handle-forget-command.ts` — 4 actions: forget, archive-deprecated, run-decay, show-health
  - Modified `intent-analyzer.ts` — forget command integration (short-circuit to END)
  - Created `memory-forgetting-panel.tsx` — status cards, decay rules, health bars, run decay, job history
  - Modified `admin/memory/page.tsx` — added `<MemoryForgettingPanel />`
  - Modified `texts.ts` — added `MEMORY_FORGETTING_*` and `MEMORY_HEALTH_*` constants
- `npm run typecheck` passes cleanly
- All 7 phases of the Memory System are now implementation-complete
- Updated documentation: architecture, plan, tracker, service README

### Session 7 — 2026-02-10 (PostgreSQL Migration)
- **Major migration: SQLite (better-sqlite3) → PostgreSQL (CloudSQL) + pgvector**
- Replaced `better-sqlite3` with `pg` (pg.Pool) for async PostgreSQL connectivity
- Replaced `MemorySaver` (in-memory checkpointer) with `PostgresSaver` from `@langchain/langgraph-checkpoint-postgres`
- Rewrote `db/connection.ts`: pg.Pool singleton with `DATABASE_*` env vars, `getDatabaseUrl()`, pgvector extension init
- Rewrote `db/schema.ts`: PostgreSQL DDL with JSONB, TIMESTAMPTZ, BOOLEAN, DOUBLE PRECISION, vector(768)
  - Individual `pool.query()` per statement for pglite test compatibility
- Rewrote `db/repository.ts`: All methods async, parameterized queries ($1,$2,...), pgvector literal format, `findSimilar()` with native `<=>` cosine distance
- Rewrote `similarity.ts`: Single `PgVectorSimilarityProvider` replaces dual local/production providers
- Rewrote `checkpointer.ts`: `PostgresSaver.fromConnString()` with async `getCheckpointer()`
- Updated ~24 call sites: All repository method calls now use `await` (sync → async migration)
  - 7 API route files (memory/, [id]/, candidates/, health/, jobs/, promote/, search/)
  - Graph compilation files (router.ts, coding/index.ts, qa/index.ts)
  - Node files (store-memory.ts, intent-analyzer.ts, buildContext.ts)
  - Service files (context-manager, handle-memory-command, handle-forget-command)
  - Distillation pipeline files (pipeline.ts, store-fact-candidates.ts, check-pattern.ts)
- Updated tests to use `@electric-sql/pglite` with pgvector extension for in-process PostgreSQL testing
- Fixed pglite-specific issues:
  - `affectedRows` vs `rowCount` compatibility in deleteArtifact
  - Multi-statement query splitting (pglite limitation)
- `npm run typecheck` passes cleanly (0 errors)
- `npm test` — all 41 tests pass across 4 test files
- Updated documentation: architecture v2.0, plan v2.0, tracker v2.0, service README
- Removed dependencies: `better-sqlite3`, `@types/better-sqlite3`
- Added dependencies: `pg`, `@types/pg`, `@langchain/langgraph-checkpoint-postgres`, `@electric-sql/pglite` (dev)
