# Memory Service

## Overview

The memory service manages both Short-Term Memory (STM) and Long-Term Memory (LTM) for Aura.

- **STM**: LangGraph `PostgresSaver` checkpointer — per `thread_id` session state, persisted in PostgreSQL
- **LTM**: PostgreSQL + pgvector repository — cross-session persistent memories with typed artifacts and native vector similarity search

## Database

### Storage Backend

PostgreSQL with the `pgvector` extension for native vector similarity search.

| Environment | Host | Port | Auth |
|---|---|---|---|
| **Local dev** | `localhost` | `5432` | password |

For cloud deployments, configure your PostgreSQL connection via environment variables.

### Configuration

Environment variables (see `.env.example`):

```bash
DATABASE_HOST=localhost
DATABASE_PORT=5432
DATABASE_USER=aura_db_admin
DATABASE_NAME=aura
# DATABASE_PASSWORD — set in .env.local (never committed)
# DATABASE_SSL=true — for staging/prod
```

### Schema

- **`memory_artifacts`** — Primary table for all memory types. Embedding column is `vector(768)` (pgvector native type). JSONB for tags, evidence, derived_from, conflicts_with. TIMESTAMPTZ for dates. BOOLEAN for validated.
- **`fact_candidates`** — Candidate facts awaiting promotion (3+ session threshold).
- **`pattern_candidates`** — Candidate patterns awaiting validation.
- **`memory_events`** — Audit log for all memory operations.
- **`schema_migrations`** — Version tracking for database migrations.

Indexes include standard B-tree on filter columns. IVFFlat index on embeddings can be added once the table has sufficient data.

### Connection Management

`db/connection.ts` creates a `pg.Pool` singleton via `globalThis` to survive Next.js module reloads. `initializeDatabase()` enables the pgvector extension, runs schema creation, and applies migrations.

## Architecture

```
memory/
├── index.ts                   Module entry, async getRepository() singleton
├── types.ts                   MemoryArtifact, ArtifactType, MemoryScope, etc.
├── stm.ts                     Short-term memory (thread deletion)
├── checkpointer.ts            LangGraph PostgresSaver checkpointer
├── retriever.ts               Priority-based staged retrieval + scoring
├── similarity.ts              PgVectorSimilarityProvider (native <=> cosine search)
├── tag-extractor.ts           Auto-extract tags from content
├── db/
│   ├── connection.ts          pg.Pool singleton (globalThis pattern)
│   ├── schema.ts              PostgreSQL DDL + pgvector + indexes
│   ├── repository.ts          MemoryRepository async CRUD class
│   └── migrations.ts          Versioned migration runner
├── distillation/
│   ├── pipeline.ts            runDistillation() — auto-extract memories from sessions
│   ├── distill-episode.ts     LLM-based episode extraction
│   ├── extract-facts.ts       Declarative fact extraction from learnings
│   ├── store-fact-candidates.ts  Candidate management + auto-promotion
│   ├── extract-guardrail.ts   Guardrail extraction from bug_fix sessions
│   └── check-pattern.ts       Pattern candidate detection
├── decay/
│   ├── config.ts              Decay rules per artifact type (TTL + min success count)
│   ├── health.ts              Health score calculator + decay eligibility checks
│   ├── conflict-detector.ts   Pattern-guardrail conflict detection
│   └── index.ts               Barrel export
└── commands/
    ├── memory-command-parser.ts    Parse "save as" + "forget" chat commands
    └── handle-forget-command.ts    Execute forget/decay/health actions
```

## Memory Types

| Type | Priority | Description |
|------|----------|-------------|
| guardrail | 1 (highest) | Rules to prevent mistakes |
| fact | 2 | Validated declarative knowledge |
| pattern | 3 | Reusable solution templates |
| episodic | 4 | Session records |
| preference | 5 (lowest) | User/team coding preferences |

## Key Operations

### Write Path

1. **Auto-extraction (distillation)**: After coding session completes → `runDistillation()` extracts episodic, facts, guardrails, patterns
2. **Explicit commands**: "save as fact: ..." → `parseMemoryCommand()` → `handleMemoryCommand()` → direct artifact creation
3. **Admin API**: `POST /api/v0/memory` → artifact creation with Zod validation

### Read Path

`retrieveMemories(repo, query, context)` — staged retrieval in priority order with multi-factor scoring:
- Type boost (guardrail: 100, fact: 80, pattern: 70, episodic: 50, preference: 20)
- Scope boost, repo match, embedding similarity, tag matches, text match
- Validated bonus, success count bonus, recency bonus

### Vector Similarity Search

Embeddings are stored as `vector(768)` columns using text-embedding-005. Similarity search uses pgvector's native `<=>` cosine distance operator via `PgVectorSimilarityProvider`, which delegates to `MemoryRepository.findSimilar()`:

```sql
SELECT *, 1 - (embedding <=> $1::vector) AS similarity
FROM memory_artifacts
WHERE embedding IS NOT NULL AND ...
ORDER BY embedding <=> $1::vector
LIMIT $N
```

### Decay & Forgetting

Dual-criteria decay system inspired by Yaadein PoC. Memories only decay if **both** conditions are met:
1. Days since last activity exceeds the type's TTL
2. Success count is below the type's minimum threshold

This protects frequently-used memories from being decayed regardless of age.

#### Decay Rules

| Type | Deprecate After | Archive After | Min Success Count |
|------|----------------|---------------|-------------------|
| episodic | 90 days | 180 days | 1 |
| pattern | 180 days | 270 days | 2 |
| guardrail | 365 days | 455 days | 0 |
| fact | 365 days | 455 days | 0 |
| preference | 365 days | 455 days | 0 |

#### Health Scores

Each artifact has a health score (0-100):
- `baseHealth = 100 - (daysSinceUse / archiveAfterDays * 100)`
- `successBoost = min(20, successCount * 5)`
- `health = clamp(baseHealth + successBoost, 0, 100)`

#### Conflict Detection

`detectConflicts(patterns, guardrails)` finds patterns that contradict guardrails based on:
- Same scope (org overlap or shared repo)
- Shared tags (topical relevance)
- Semantic keyword conflicts (always/never, skip/must)

#### Trigger Modes

1. **Admin UI**: Run Decay Job button with dry-run toggle at `/admin/memory`
2. **Chat**: `run decay`, `forget memory <id>`, `show memory health`, `forget all deprecated`
3. **API**: `POST /api/v0/memory/jobs/decay` — suitable for cron/background jobs

### Success Count Tracking

Incremented when a retrieved memory is fed into an LLM prompt (not just retrieved):
- QA `buildContext` node
- Coding `buildResearchContext()` (context-manager)
- Coding `buildPlanContext()` (context-manager)

Also updates `last_used_at`, which resets the decay timer.

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/v0/memory` | List artifacts (with filters) |
| POST | `/api/v0/memory` | Create artifact |
| GET | `/api/v0/memory/:id` | Get single artifact |
| PATCH | `/api/v0/memory/:id` | Update artifact |
| DELETE | `/api/v0/memory/:id` | Archive artifact |
| GET | `/api/v0/memory/search` | Scored search |
| GET | `/api/v0/memory/candidates` | List fact/pattern candidates |
| POST | `/api/v0/memory/promote` | Promote candidate to artifact |
| POST | `/api/v0/memory/jobs/decay` | Run decay job |
| GET | `/api/v0/memory/jobs` | Decay job history |
| GET | `/api/v0/memory/health` | Health scores for active memories |

## STM Operations

STM is managed by LangGraph's `PostgresSaver` checkpointer, providing persistent graph state across server restarts and multiple pods:

```typescript
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
const checkpointer = PostgresSaver.fromConnString(connectionString);
await checkpointer.setup(); // Creates checkpoint tables
```

State schema is defined in graph state annotations. All graphs share the same PostgreSQL database.

## Testing

Tests use `@electric-sql/pglite` with the built-in pgvector extension for true integration tests against an in-process PostgreSQL instance:

```typescript
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite/vector';

const pglite = new PGlite({ extensions: { vector } });
```

## References

- Architecture: `docs/memory-system-architecture.md`
- Design Plan: `docs/memory-system-plan.md`
- Tracker: `docs/memory-system-tracker.md`
