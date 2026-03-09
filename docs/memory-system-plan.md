# Aura Memory System - Design & Implementation Plan

> **Status**: Approved | **Version**: 2.0 | **Last Updated**: 2026-02-10
>
> Reference PoC: [Yaadein](https://github.com/anthropics/yaadein) | Reference Docs: `agent-memory-architecture-2025.md`, `aura_agentic_system_technical_requirements_initial_draft_proposal_v_0.md`

---

## 1. Executive Summary

Bring a production-grade memory system to Aura, adapted from the Yaadein PoC and guided by the technical proposal documents. The system will:

- **Extract memories automatically** from conversations (episodic, facts, guardrails, patterns)
- **Accept explicit memory commands** ("save this as fact for mithril") via chat + admin UI
- **Retrieve relevant memories** during all Aura flows (QA, Coding) to improve response quality
- **Provide admin controls** for reviewing, approving, rejecting memories
- **Use PostgreSQL** (CloudSQL with pgvector) for all environments — native vector similarity search

### Key Design Principles

- **No regressions** - existing Aura flows (QA, Coding, HITL) must continue working
- **Additive integration** - memory is an enhancement layer, not a rewrite
- **Clear abstractions** - repository pattern so DB can be swapped without touching business logic
- **Simple distillation** - plain async function pipeline (not a separate LangGraph subgraph) — keeps it lightweight and debuggable
- **Scoped memories** - user / repo / org scopes (same as Yaadein)
- **Embeddings from day 1** - generate and store embeddings using existing VertexAI; pgvector native `vector(768)` column with `<=>` cosine distance operator
- **Tags are first-class** - auto-extracted + user-specified tags used in retrieval scoring

---

## 2. Memory Types & Schema (Final)

### 2.1 Memory Artifact Types

| Type | Priority | Description | Source | Example |
|------|----------|-------------|--------|---------|
| **guardrail** | 1 (highest) | Rules to prevent mistakes | Auto-extracted from bug_fix sessions, explicit user input | "Always check token expiry on 401 errors" |
| **fact** | 2 | Validated declarative knowledge | Auto-promoted from fact candidates (3+ sessions), explicit user/admin input | "Auth tokens expire after 24 hours" |
| **pattern** | 3 | Reusable solution templates | Auto-extracted when 2+ similar solutions exist | "Pagination with cursor-based approach" |
| **episodic** | 4 | Session records (what happened) | Auto-extracted from every completed coding session | "Added dark mode toggle to settings page" |
| **preference** | 5 (lowest) | User/team preferences & coding style | Explicit user input via chat or admin only | "Use 2-space indentation", "Prefer Tailwind over CSS modules" |

### 2.2 Database Schema

```sql
-- PostgreSQL with pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Core memory artifacts table
CREATE TABLE IF NOT EXISTS memory_artifacts (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK(type IN ('episodic','pattern','guardrail','fact','preference')),
  scope TEXT NOT NULL CHECK(scope IN ('user','repo','org')),
  owner_user_id TEXT,
  repo_id TEXT,
  org_id TEXT NOT NULL DEFAULT 'default',
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags JSONB NOT NULL DEFAULT '[]',
  evidence JSONB NOT NULL DEFAULT '[]',
  derived_from JSONB NOT NULL DEFAULT '[]',
  conflicts_with JSONB NOT NULL DEFAULT '[]',
  confidence DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  validated BOOLEAN NOT NULL DEFAULT false,
  success_count INTEGER NOT NULL DEFAULT 0,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','deprecated','archived')),
  source TEXT NOT NULL DEFAULT 'auto' CHECK(source IN ('auto','explicit','admin')),
  embedding vector(768)               -- pgvector native type for 768-dim embeddings
);

-- Fact candidates (require corroboration before promotion)
CREATE TABLE IF NOT EXISTS fact_candidates (
  id TEXT PRIMARY KEY,
  statement TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'repo',
  repo_id TEXT,
  supporting_sessions JSONB NOT NULL DEFAULT '[]',
  first_seen_at TIMESTAMPTZ NOT NULL,
  promoted_to_fact_id TEXT,
  created_at TIMESTAMPTZ NOT NULL
);

-- Pattern candidates
CREATE TABLE IF NOT EXISTS pattern_candidates (
  id TEXT PRIMARY KEY,
  signature TEXT NOT NULL,
  supporting_episodes JSONB NOT NULL DEFAULT '[]',
  proposal JSONB NOT NULL,
  validated BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL
);

-- Event log for audit trail
CREATE TABLE IF NOT EXISTS memory_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_artifacts_type ON memory_artifacts(type);
CREATE INDEX IF NOT EXISTS idx_artifacts_scope ON memory_artifacts(scope);
CREATE INDEX IF NOT EXISTS idx_artifacts_status ON memory_artifacts(status);
CREATE INDEX IF NOT EXISTS idx_artifacts_repo ON memory_artifacts(repo_id);
CREATE INDEX IF NOT EXISTS idx_artifacts_org ON memory_artifacts(org_id);
CREATE INDEX IF NOT EXISTS idx_artifacts_owner ON memory_artifacts(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_artifacts_created ON memory_artifacts(created_at);
CREATE INDEX IF NOT EXISTS idx_artifacts_last_used ON memory_artifacts(last_used_at);
CREATE INDEX IF NOT EXISTS idx_fact_candidates_statement ON fact_candidates(statement);
CREATE INDEX IF NOT EXISTS idx_candidates_signature ON pattern_candidates(signature);
```

### 2.3 TypeScript Types

```typescript
export type ArtifactType = 'episodic' | 'pattern' | 'guardrail' | 'fact' | 'preference';
export type MemoryScope = 'user' | 'repo' | 'org';
export type MemoryStatus = 'active' | 'deprecated' | 'archived';
export type MemorySource = 'auto' | 'explicit' | 'admin';

export interface MemoryArtifact {
  id: string;
  type: ArtifactType;
  scope: MemoryScope;
  ownerUserId?: string;
  repoId?: string;
  orgId: string;
  title: string;
  content: string;
  tags: string[];
  evidence: EvidenceRef[];
  derivedFrom: string[];
  conflictsWith: string[];
  confidence: number;
  validated: boolean;
  successCount: number;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
  status: MemoryStatus;
  source: MemorySource;
  embedding?: number[];
}
```

---

## 3. Memory Lifecycle

### 3.1 Automatic Memory Extraction (Distillation Pipeline)

Triggered when a coding session completes successfully (after `ship` node).

**NOT a LangGraph subgraph** — implemented as a plain async function pipeline (`runDistillation(session)`) that calls each step sequentially. Rationale: the flow is linear with simple conditionals, a full graph adds unnecessary complexity.

```
Session Ends (ship complete)
       |
       v
 distill_episode    LLM extracts summary, actions, outcome, learnings
       |
  shouldStore? --No--> END
       | Yes
       v
 store_episode      Persist episodic artifact to memory_artifacts
       |
       v
 extract_facts      Pull learnings from episode -> fact candidates
       |
       v
 store_fact_candidates   Create/update candidates; auto-promote at 3+ sessions
       |
  isBugFix? --No--> check_pattern
       | Yes
       v
 extract_guardrail  Create guardrail rule from bug fix
       |
       v
 store_guardrail    Persist guardrail to memory_artifacts
       |
       v
 check_pattern      Look for similar episodes -> pattern candidates
       |
       v
     END
```

### 3.2 Explicit Memory Commands (Chat)

The intent analyzer detects memory commands:

- `"save as fact: Auth tokens expire after 24 hours"` -> fact for current repo
- `"save as fact for mithril: Page renderer uses Astro islands"` -> fact scoped to mithril
- `"save as preference: Prefer functional components"` -> user preference
- `"save as guardrail: Never commit .env files"` -> guardrail for current repo
- `"save as guardrail for org: Always use semantic versioning"` -> org guardrail

These bypass distillation and create artifacts directly with `source: 'explicit'`.

### 3.3 Admin Portal Flows

Admin can: review fact/pattern candidates (approve/reject), edit any artifact (title, content, tags, scope, status), archive/delete memories, manually create any memory type, view audit log.

### 3.4 Memory Decay & Forgetting

Inspired by the Yaadein PoC's forgetting system. Uses **dual criteria** (time + success count) to protect frequently-used memories from decay.

#### Decay Rules per Type

| Type | Deprecate After | Archive After | Min Success Count |
|------|----------------|---------------|-------------------|
| episodic | 90 days | 180 days | 1 |
| pattern | 180 days | 270 days | 2 |
| guardrail | 365 days | 455 days | 0 |
| fact | 365 days | 455 days | 0 |
| preference | 365 days | 455 days | 0 |

**Dual criteria**: An artifact is eligible for decay ONLY if `daysSinceLastActivity >= TTL AND successCount < minSuccessCount`. This protects memories that are actively used by the LLM from being decayed regardless of age.

#### Health Score

Each memory has a health score (0-100) computed as:
- `baseHealth = 100 - (daysSinceUse / archiveAfterDays * 100)` — linear decay
- `successBoost = min(20, successCount * 5)` — usage protection
- `health = clamp(baseHealth + successBoost, 0, 100)`

#### Success Count Tracking

Success count is incremented when a retrieved memory is fed into an LLM prompt (at the actual consumption point, not just retrieval). Three integration points:
1. QA `buildContext` node — after `retrieveMemories()` injects into QA prompt
2. Coding `buildResearchContext()` — after SQLite retrieval for research
3. Coding `buildPlanContext()` — after guardrails/facts injected into plan prompt

#### Pattern-Guardrail Conflict Detection

The decay job includes a conflict detection pass: patterns that semantically contradict guardrails (same scope, shared tags, opposing keywords like always/never) are deprecated.

#### Three Trigger Modes

1. **Manual (Admin UI)**: "Run Decay Job" button with dry-run toggle in the forgetting panel at `/admin/memory`
2. **Chat-based**: Commands like `run decay`, `forget memory <id>`, `show memory health`, `forget all deprecated`
3. **API**: `POST /api/v0/memory/jobs/decay` with `{ dryRun: true|false }` — suitable for cron/background jobs

#### Chat-Based Forget Commands

Detected via regex in the intent analyzer before LLM classification:
- `forget memory <id>` / `delete memory <id>` — archive specific artifact
- `forget all deprecated` / `archive deprecated memories` — batch archive
- `run decay` / `run memory decay` / `run decay job` — execute full decay job
- `show memory health` / `memory health` / `list decaying memories` — show at-risk memories

#### Health API

`GET /api/v0/memory/health` — returns all active memories with health scores, sorted by health (ascending = most at risk first). Supports filtering by type and pagination.

---

## 4. Memory Retrieval

### 4.1 Retrieval Priority System

Staged retrieval in priority order:

1. **Guardrails** (repo + org scope) — base score: 100
2. **Facts** (repo + org scope) — base score: 80
3. **Patterns** (repo scope) — base score: 70
4. **Episodic** (repo scope) — base score: 50
5. **Preferences** (user scope) — base score: 20

Additional scoring factors:
- Embedding similarity: up to +50 (when cosine > 0.7 threshold)
- Tag matches: +10 per matching tag
- Text match: keyword overlap, up to +30
- Repo match: +25
- Scope boost: repo +30, org +20, user +10
- Validated: +15
- Success count: +5 per use (max +25)
- Recency: +20 (7d), +15 (30d), +10 (90d), +5 (180d)

### 4.2 Embedding Lifecycle

**Write path**: Generate embedding via `VertexAIEmbeddings.embedQuery(title + content + tags)` -> store as native `vector(768)` column in PostgreSQL via pgvector literal format `[0.1,0.2,...]`.

**Read path**: Embed query -> `PgVectorSimilarityProvider` uses `1 - (embedding <=> $1::vector) AS similarity` in SQL -> all similarity computation in the database, zero JS math.

**SimilarityProvider**: Single implementation — `PgVectorSimilarityProvider` delegates to `MemoryRepository.findSimilar()` which uses pgvector's native `<=>` cosine distance operator. The `cosineSimilarity()` JS utility function is retained for edge cases but not used in the main retrieval path.

**Fallback**: If VertexAI unavailable, artifacts stored without embeddings (null). Retrieval uses text match + tag match + metadata scoring only.

### 4.3 Scope Rules

**On write:**
- Auto-extraction: **always `scope='repo'`** (NEVER auto-promoted to org)
- Explicit commands: default to repo; org only when user explicitly says "for org"
- Admin UI: explicit scope selection with org confirmation warning

**On read:**
- Guardrails/Facts: `(scope='repo' AND repo_id=X) OR (scope='org' AND org_id=Y)`
- Patterns/Episodic: `scope='repo' AND repo_id=X`
- Preferences: `scope='user' AND owner_user_id=Z`

**Org protection**: Org-scoped memories are high-visibility. Only appropriate for deployment procedures, org-wide conventions, shared infrastructure patterns, cross-repo architectural rules.

### 4.4 Tag Auto-Extraction

Sources: keyword extraction from content, IntentSpec scope areas, file paths from session, user-specified tags from explicit commands. Stored as JSON array, used in retrieval scoring (+10 per match).

### 4.5 Integration Points

| Integration Point | What's Retrieved | How It's Used |
|---|---|---|
| Coding: Research node | episodic, pattern, guardrail, fact | Seed research context |
| Coding: Plan node | patterns | Reference implementations |
| Coding: Code generation | guardrails, preferences | Constraints in prompt |
| QA: Build context | facts, episodic | Ground answers with knowledge |
| QA: Generate answer | facts | Include in answer prompt |

---

## 5. Architecture & File Structure

### 5.1 New Files

```
src/agents/services/memory/
  db/connection.ts          pg.Pool singleton + getDatabaseUrl()
  db/schema.ts              PostgreSQL DDL (JSONB, TIMESTAMPTZ, vector)
  db/repository.ts          Async MemoryRepository CRUD class
  db/migrations.ts          Migration runner (schema_migrations table)
  retriever.ts              Priority-based retrieval + scoring
  similarity.ts             SimilarityProvider + PgVectorSimilarityProvider
  distillation/pipeline.ts  Async function pipeline (NOT LangGraph)
  distillation/distill-episode.ts
  distillation/extract-facts.ts
  distillation/store-fact-candidates.ts
  distillation/extract-guardrail.ts
  distillation/check-pattern.ts
  decay/config.ts           DecayRule per type + DECAY_RULES constants
  decay/health.ts           calculateHealth(), shouldDeprecate(), shouldArchive()
  decay/conflict-detector.ts  detectConflicts() pattern vs guardrail
  decay/index.ts            Barrel export
  tag-extractor.ts          Auto-extract tags from content
  commands/memory-command-parser.ts    Parse save + forget commands
  commands/handle-forget-command.ts    Execute forget/decay/health actions

src/app/api/v0/memory/
  route.ts                  GET (list) + POST (create)
  [id]/route.ts             GET/PATCH/DELETE single artifact
  search/route.ts           GET search with scoring
  candidates/route.ts       GET fact/pattern candidates
  promote/route.ts          POST promote candidate
  jobs/route.ts             POST decay job + GET job history
  health/route.ts           GET health scores for active memories

src/app/admin/memory/page.tsx
src/components/admin/memory/
  memory-explorer.tsx           Browse & filter artifacts
  memory-detail.tsx             View/edit single artifact
  candidates-list.tsx           Review candidates (approve/reject)
  memory-stats.tsx              Dashboard counts & activity
  memory-create-form.tsx        Manual memory creation form
  memory-forgetting-panel.tsx   Health visualization, decay controls, job history
```

### 5.2 Files to Modify

| File | Change |
|------|--------|
| `src/agents/services/memory/index.ts` | Async getRepository() singleton |
| `src/agents/services/memory/types.ts` | Add MemoryArtifact, FactCandidate, etc. |
| `src/agents/types/contracts.ts` | Replace LTMEntry with MemoryArtifact |
| `src/agents/nodes/coding/store-memory.ts` | Trigger distillation pipeline |
| `src/agents/nodes/shared/intent-analyzer.ts` | Detect memory save + forget commands |
| `src/agents/nodes/coding/research.ts` | Query LTM for context |
| `src/agents/nodes/qa/buildContext.ts` | Query LTM for facts/guardrails + increment success count |
| `src/agents/utils/ltm-entry.ts` | Adapt to MemoryArtifact |
| `src/agents/services/context-manager/service.ts` | SQLite retrieval + success count tracking |
| `src/app/admin/page.tsx` | Add nav link to /admin/memory |
| `src/app/admin/memory/page.tsx` | Add forgetting panel to admin page |
| `src/app/api/v0/memory/jobs/route.ts` | Dual criteria + conflict detection + job history GET |
| `src/lib/constants/texts.ts` | Add forgetting-related text constants |
| `package.json` | Add pg, @langchain/langgraph-checkpoint-postgres |

---

## 6. Backwards Compatibility

- **STM / Checkpointer**: Migrated from `MemorySaver` (in-memory) to `PostgresSaver` (database-backed). Shares the same PostgreSQL instance as the memory system. `getCheckpointer()` is now async.
- **Graph structure**: Unchanged. `storeMemory` node already exists in coding graph. Graph compilation now uses async `getCheckpointer()`.
- **InMemoryStore**: Fully removed. Was LTM-only (confirmed). Clean replacement with PostgreSQL repository.
- **All repository methods are async** — every call site updated to use `await`.

---

## 7. Implementation Phases

See `docs/memory-system-tracker.md` for detailed task tracking with delegation markers.

| Phase | Goal | Key Deliverables |
|-------|------|-----------------|
| 1 | Foundation | SQLite DB, schema, MemoryRepository, types |
| 2 | Distillation Pipeline | Auto-extract memories from sessions |
| 3 | Memory Retrieval | Integrate retriever into QA + Coding flows |
| 4 | Explicit Commands | "save as fact for mithril" from chat |
| 5 | Admin API | REST endpoints for memory management |
| 6 | Admin UI | Memory admin page at /admin/memory |
| 7 | Forgetting & Decay | Dual-criteria decay, health scores, conflict detection, forget commands, admin panel |

---

## 8. Production Migration (COMPLETED)

The migration from SQLite (better-sqlite3) to PostgreSQL (CloudSQL) + pgvector is complete:

1. **db/connection.ts**: Replaced `better-sqlite3` singleton with `pg.Pool` singleton. Config from `DATABASE_*` env vars. Exports `getPool()`, `getDatabaseUrl()`, `initializeDatabase()`, `closeDatabase()`.
2. **db/schema.ts**: PostgreSQL DDL with `JSONB`, `TIMESTAMPTZ`, `BOOLEAN`, `DOUBLE PRECISION`, `vector(768)`. Each statement as individual `pool.query()` call for pglite test compatibility.
3. **db/repository.ts**: All methods async. Parameterized queries (`$1, $2, ...`). pgvector literal format for embeddings. `findSimilar()` uses native `<=>` cosine distance.
4. **similarity.ts**: Single `PgVectorSimilarityProvider` replaces `InMemorySimilarityProvider`. Delegates to `MemoryRepository.findSimilar()`.
5. **checkpointer.ts**: `MemorySaver` replaced with `PostgresSaver.fromConnString()` from `@langchain/langgraph-checkpoint-postgres`. Async `getCheckpointer()`.
6. **All call sites**: Updated to `await` async repository methods (~24 files).
7. **Tests**: Use `@electric-sql/pglite` with pgvector extension for in-process PostgreSQL testing.
8. **Dependencies**: Added `pg`, `@langchain/langgraph-checkpoint-postgres`. Removed `better-sqlite3`, `@types/better-sqlite3`.

Connection strategy:

| Environment | Host | Port | Auth |
|---|---|---|---|
| Local dev | `localhost` (via IAP SSH tunnel) | `5432` | password (`aura_db_admin`) |
| Staging | `cloud-sql-proxy.pgb.svc.cluster.local` | `5440` | IAM service account |
| Production | `10.204.85.38` | `5432` | IAM service account |

---

## 9. Key Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Database | PostgreSQL (CloudSQL) + pgvector | Native vector search, JSONB, TIMESTAMPTZ. Same DB for all environments. |
| Memory types | episodic, pattern, guardrail, fact, preference | Proven in Yaadein PoC. |
| Scoping | user / repo / org | Multi-repo + user prefs + org-wide rules |
| Fact promotion | 3+ supporting sessions | Prevents noise; corroborated facts only |
| Retrieval | Priority-based staged | Guardrails first (prevent mistakes) |
| Distillation | Plain async pipeline | NOT LangGraph subgraph. Simpler to debug/test. |
| Embeddings | VertexAI + pgvector | Native `vector(768)` column + `<=>` cosine distance. PgVectorSimilarityProvider for all environments. |
| Scope protection | Org never auto-created | Auto-extraction always repo. Org only via explicit "for org" or admin. |
| Admin UI | Sibling at /admin/memory | Same AdminProvider, Shadcn, patterns as repo page |
| InMemoryStore | Fully removed | LTM-only, zero STM dependency. Replaced with PostgreSQL repository. |
| Checkpointer | PostgresSaver | Database-backed persistence. Shares PostgreSQL instance with memory system. |
| Decay criteria | Dual (time + success count) | Yaadein-inspired. Protects frequently-used memories from age-based decay. |
| Forgetting triggers | UI + Chat + API | Three modes: manual button, chat commands, REST endpoint for background jobs. |
| Conflict detection | Pattern vs guardrail | Deprecates patterns that contradict guardrails. Scope + tag + semantic overlap. |
| Success count tracking | At LLM consumption | Incremented when memory is actually fed into prompt, not just retrieved. |
