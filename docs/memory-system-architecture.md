# Aura Memory System - Architecture Document

> **Status**: Approved | **Version**: 2.1 | **Last Updated**: 2026-02-12
>
> **Recent Updates (Feb 12)**:
> - Retrieval scoring optimized: 0.7 × cosine (PRIMARY signal) + metadata multipliers
> - Pattern detection threshold tuned to 0.70 for real VertexAI embeddings
> - All episodes now use real semantic embeddings (no synthetic data)
>
> Companion to: [memory-system-plan.md](./memory-system-plan.md) | Tracker: [memory-system-tracker.md](./memory-system-tracker.md)

---

## 1. System Overview

### 1.1 Where Memory Fits in Aura

The memory system is an **additive layer** that enhances existing Aura flows without modifying their structure. It plugs into the existing graph nodes at well-defined integration points.

```
                         ┌─────────────────────────────────────────────┐
                         │                 AURA SYSTEM                 │
                         │                                             │
  User Message ─────────>│  ┌──────────────┐                          │
                         │  │    Router     │                          │
                         │  │  (LangGraph)  │                          │
                         │  └──────┬───────┘                          │
                         │         │                                   │
                         │    ┌────┴────┐                              │
                         │    │         │                              │
                         │    v         v                              │
                         │ ┌──────┐ ┌────────┐                        │
                         │ │  QA  │ │ Coding │                        │
                         │ │ Sub- │ │ Sub-   │                        │
                         │ │graph │ │ graph  │                        │
                         │ └──┬───┘ └───┬────┘                        │
                         │    │         │                              │
                         │    │    ┌────┴──────────┐                   │
                         │    │    │  storeMemory  │                   │
                         │    │    │    (node)     │                   │
                         │    │    └────┬──────────┘                   │
                         │    │         │                              │
                         │    v         v                              │
                         │ ┌──────────────────────────────────────┐   │
                         │ │         MEMORY LAYER (NEW)           │   │
                         │ │                                      │   │
                         │ │  ┌───────────┐  ┌─────────────────┐  │   │
                         │ │  │ Retriever │  │  Distillation   │  │   │
                         │ │  │ (read)    │  │  Pipeline       │  │   │
                         │ │  └─────┬─────┘  │  (write)        │  │   │
                         │ │        │        └────────┬────────┘  │   │
                         │ │        v                 v           │   │
                         │ │  ┌──────────────────────────────┐    │   │
                         │ │  │    MemoryRepository (CRUD)   │    │   │
                         │ │  └──────────────┬───────────────┘    │   │
                         │ │                 v                    │   │
                         │ │  ┌──────────────────────────────┐    │   │
                         │ │  │  PostgreSQL (CloudSQL) +     │    │   │
                         │ │  │  pgvector (all environments) │    │   │
                         │ │  └──────────────────────────────┘    │   │
                         │ └──────────────────────────────────────┘   │
                         │                                             │
                         │ ┌──────────────────────────────────────┐   │
                         │ │         EXISTING (UPDATED)            │   │
                         │ │  STM (PostgresSaver/Checkpointer)     │   │
                         │ │  LLM Service (Vertex AI Gemini)      │   │
                         │ │  HITL (interrupt/resume)              │   │
                         │ └──────────────────────────────────────┘   │
                         └─────────────────────────────────────────────┘
```

### 1.2 Key Architectural Boundaries

| Boundary | Existing System | Memory System | Interaction |
|----------|----------------|---------------|-------------|
| STM | PostgresSaver (checkpointer.ts) | Shares PostgreSQL connection | Same DB, separate tables |
| LTM | MemoryRepository (repository.ts) | PostgreSQL + pgvector | Native vector search |
| Graph Nodes | research, buildContext, storeMemory | Enhanced with memory retrieval/storage | Additive calls |
| Intent Analyzer | Classifies QA vs Coding | **Enhanced** to detect memory commands | New route branch |

---

## 2. Component Diagram

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    MEMORY SYSTEM COMPONENTS                             │
│                                                                         │
│  ┌─────────────────────────────────────────────────────────────────┐   │
│  │                      WRITE PATH                                  │   │
│  │                                                                  │   │
│  │  ┌──────────────┐    ┌──────────────┐    ┌──────────────────┐   │   │
│  │  │  Distillation │    │  Command     │    │   Admin API      │   │   │
│  │  │  Pipeline     │    │  Parser      │    │   Routes         │   │   │
│  │  │  (auto)       │    │  (explicit)  │    │   (admin)        │   │   │
│  │  └──────┬────────┘    └──────┬───────┘    └────────┬─────────┘   │   │
│  │         │                    │                      │            │   │
│  │         v                    v                      v            │   │
│  │  ┌──────────────────────────────────────────────────────────┐   │   │
│  │  │                  Tag Extractor                            │   │   │
│  │  │  (keywords + intent + file paths + user-specified)       │   │   │
│  │  └──────────────────────────┬───────────────────────────────┘   │   │
│  │                             │                                   │   │
│  │                             v                                   │   │
│  │  ┌──────────────────────────────────────────────────────────┐   │   │
│  │  │              VertexAI Embeddings                          │   │   │
│  │  │  text-embedding-005 (768 dims)                           │   │   │
│  │  │  embedText = title + content + tags                      │   │   │
│  │  └──────────────────────────┬───────────────────────────────┘   │   │
│  │                             │                                   │   │
│  └─────────────────────────────┼───────────────────────────────────┘   │
│                                v                                       │
│  ┌─────────────────────────────────────────────────────────────────┐   │
│  │                    STORAGE LAYER                                 │   │
│  │                                                                  │   │
│  │  ┌──────────────────────────────────────────────────────────┐   │   │
│  │  │              MemoryRepository                             │   │   │
│  │  │  createArtifact()  getArtifact()  listArtifacts()        │   │   │
│  │  │  updateArtifact()  deleteArtifact()                      │   │   │
│  │  │  createFactCandidate()  createPatternCandidate()         │   │   │
│  │  │  logEvent()  getStats()                                  │   │   │
│  │  └──────────────────────────┬───────────────────────────────┘   │   │
│  │                             │                                   │   │
│  │  ┌──────────────────────────┴───────────────────────────────┐   │   │
│  │  │              Database (connection.ts)                      │   │   │
│  │  │  PostgreSQL (pg.Pool) + pgvector extension                │   │   │
│  │  │  embedding as vector(768), JSONB columns, TIMESTAMPTZ     │   │   │
│  │  │  Local: localhost:5432 (via IAP tunnel to CloudSQL)       │   │   │
│  │  │  Prod:  CloudSQL direct (10.204.85.38:5432)               │   │   │
│  │  └──────────────────────────────────────────────────────────┘   │   │
│  │                                                                  │   │
│  └─────────────────────────────────────────────────────────────────┘   │
│                                ^                                       │
│  ┌─────────────────────────────┼───────────────────────────────────┐   │
│  │                      READ PATH                                  │   │
│  │                             │                                   │   │
│  │  ┌──────────────────────────┴───────────────────────────────┐   │   │
│  │  │              Memory Retriever                             │   │   │
│  │  │  retrieveMemories(query, { userId, repoId, orgId })      │   │   │
│  │  │  Staged: guardrails -> facts -> patterns -> episodic     │   │   │
│  │  │          -> preferences                                  │   │   │
│  │  └───────────────────┬──────────────────────────────────────┘   │   │
│  │                      │                                          │   │
│  │                      v                                          │   │
│  │  ┌──────────────────────────────────────────────────────────┐   │   │
│  │  │           SimilarityProvider (interface)                  │   │   │
│  │  │                                                          │   │   │
│  │  │  ┌──────────────────────────────────────────────────┐   │   │   │
│  │  │  │ PgVectorSimilarityProvider                        │   │   │   │
│  │  │  │ (all environments)                                │   │   │   │
│  │  │  │                                                   │   │   │   │
│  │  │  │ SQL: 1 - (embedding <=> $1::vector) AS similarity │   │   │   │
│  │  │  │ Native pgvector cosine distance in PostgreSQL      │   │   │   │
│  │  │  │ ORDER BY embedding <=> $1::vector LIMIT $N        │   │   │   │
│  │  │  └──────────────────────────────────────────────────┘   │   │   │
│  │  └──────────────────────────────────────────────────────────┘   │   │
│  │                                                                  │   │
│  └─────────────────────────────────────────────────────────────────┘   │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Data Flow Diagrams

### 3.1 Write Path: Auto-Extraction (Distillation Pipeline)

Triggered after a successful coding session (ship node completes).

```
  Coding Subgraph                    Distillation Pipeline
  ┌─────────────┐                    ┌──────────────────────────────────────┐
  │             │                    │                                      │
  │  ... nodes  │                    │  1. distillEpisode(session)          │
  │     |       │                    │     │ LLM call: extract summary,    │
  │  ship node  │                    │     │ actions, outcome, learnings   │
  │     |       │                    │     │ Determine sessionType         │
  │  storeMemory│─── calls ─────>   │     v                               │
  │   node      │  runDistillation() │  2. shouldStore?                    │
  │             │                    │     │ Yes if evidence OR conf>=0.7  │
  └─────────────┘                    │     v                               │
                                     │  3. storeEpisode()                  │
                                     │     │ Create MemoryArtifact         │
                                     │     │ type='episodic', scope='repo' │
                                     │     │ Generate embedding            │
                                     │     │ Auto-extract tags             │
                                     │     v                               │
                                     │  4. extractFacts()                  │
                                     │     │ Pull learnings -> statements  │
                                     │     v                               │
                                     │  5. storeFactCandidates()           │
                                     │     │ Create/update candidates      │
                                     │     │ Auto-promote at 3+ sessions   │
                                     │     v                               │
                                     │  6. if (sessionType === 'bug_fix')  │
                                     │     │  extractGuardrail()           │
                                     │     │  storeGuardrail()             │
                                     │     v                               │
                                     │  7. checkPattern()                  │
                                     │     │ Look for similar episodes     │
                                     │     │ Create pattern candidate      │
                                     │     v                               │
                                     │  END                                │
                                     └──────────────────────────────────────┘
```

### 3.1b Pattern Detection with Real Embeddings (Updated Feb 2026)

Pattern detection has been tuned for real VertexAI embeddings (text-embedding-005):

```
  Episode Clustering via Similarity Threshold
  ════════════════════════════════════════════

  Process:
    1. New episode created with VertexAI embedding
    2. Find similar episodic artifacts in same repo via pgvector
    3. Filter results by: cosine_similarity >= 0.70 (threshold)
    4. If 2+ similar episodes exist → Create pattern candidate
    5. Pattern candidates auto-promote to artifacts after admin validation
```

### 3.2 Write Path: Explicit Memory Commands

```
  User Chat                    Intent Analyzer              Memory Command Parser
  ┌──────────────┐            ┌──────────────────┐         ┌──────────────────────┐
  │ "save as     │            │                  │         │                      │
  │  fact for    │──message──>│ Detect memory    │──parse─>│ Extract:             │
  │  mithril:    │            │ command pattern  │         │  - type: 'fact'      │
  │  Page uses   │            │ "save as <type>" │         │  - target: 'mithril' │
  │  Astro"      │            │                  │         │  - content: "Page.." │
  └──────────────┘            └──────────────────┘         └──────────┬───────────┘
                                                                      │
                                                                      v
                                                           ┌──────────────────────┐
                                                           │ Create Artifact      │
                                                           │  type: 'fact'        │
                                                           │  scope: 'repo'       │
                                                           │  repoId: 'mithril'   │
                                                           │  source: 'explicit'  │
                                                           │  + generate embedding│
                                                           │  + extract tags      │
                                                           └──────────┬───────────┘
                                                                      │
                                                                      v
                                                           ┌──────────────────────┐
                                                           │ MemoryRepository     │
                                                           │ .createArtifact()    │
                                                           └──────────────────────┘
```

### 3.3 Read Path: Memory Retrieval During Aura Flows

```
  Research/BuildContext Node              Memory Retriever
  ┌──────────────────────┐              ┌─────────────────────────────────────┐
  │                      │              │                                     │
  │ Query: "add          │              │  1. Embed query via VertexAI        │
  │ pagination to        │──retrieve──> │     queryEmb = embedQuery(query)    │
  │ API endpoint"        │              │                                     │
  │                      │              │  2. Stage 1: GUARDRAILS             │
  │ Context:             │              │     WHERE (repo_id='mithril'        │
  │  userId: 'ashish'    │              │       OR scope='org')               │
  │  repoId: 'mithril'  │              │     + similarity scoring            │
  │  orgId: 'default'    │              │     + tag/text/metadata scoring     │
  └──────────────────────┘              │                                     │
                                        │  3. Stage 2: FACTS                  │
         ┌──────────────────────┐       │     (same scope filter)             │
         │ Scored Results       │       │                                     │
         │                      │       │  4. Stage 3: PATTERNS               │
         │ guardrail: "Always   │<──────│     WHERE repo_id='mithril'         │
         │  validate page param"│       │                                     │
         │  score: 145          │       │  5. Stage 4: EPISODIC               │
         │                      │       │     WHERE repo_id='mithril'         │
         │ fact: "API uses      │       │                                     │
         │  cursor pagination"  │       │  6. Stage 5: PREFERENCES            │
         │  score: 132          │       │     WHERE owner_user_id='ashish'    │
         │                      │       │                                     │
         │ preference: "Use     │       │  7. Merge, deduplicate, rank        │
         │  TypeScript strict"  │       │     Return top-N by score           │
         │  score: 48           │       │                                     │
         └──────────────────────┘       └─────────────────────────────────────┘
```

### 3.4 Admin Path

```
  Admin UI (/admin/memory)          API Routes (/api/v0/memory)      Repository
  ┌──────────────────────┐         ┌─────────────────────────┐      ┌──────────┐
  │                      │         │                         │      │          │
  │ Memory Explorer      │──GET───>│ GET /memory             │─────>│ list()   │
  │  (browse/filter)     │<────────│  ?type=fact&scope=repo  │<─────│          │
  │                      │         │                         │      │          │
  │ Memory Detail        │──PATCH─>│ PATCH /memory/:id       │─────>│ update() │
  │  (edit/archive)      │<────────│  { tags, status, ... }  │<─────│          │
  │                      │         │                         │      │          │
  │ Candidates List      │──POST──>│ POST /memory/promote    │─────>│ promote  │
  │  (approve/reject)    │<────────│  { candidateId, type }  │<─────│ ToFact() │
  │                      │         │                         │      │          │
  │ Create Form          │──POST──>│ POST /memory            │─────>│ create() │
  │  (new artifact)      │<────────│  { type, content, ... } │<─────│          │
  │                      │         │                         │      │          │
  │ Memory Stats         │──GET───>│ GET /memory/stats       │─────>│ stats()  │
  │  (dashboard)         │<────────│                         │<─────│          │
  │                      │         │                         │      │          │
  │ Forgetting Panel     │──GET───>│ GET /memory/health      │─────>│ list() + │
  │  (health, decay)     │<────────│  ?sortBy=health         │<─────│ health() │
  │                      │         │                         │      │          │
  │                      │──POST──>│ POST /memory/jobs/decay │─────>│ decay()  │
  │  [Run Decay Job]     │<────────│  { dryRun: true|false } │<─────│          │
  │                      │         │                         │      │          │
  │                      │──GET───>│ GET /memory/jobs        │─────>│ events() │
  │  [Job History]       │<────────│  (decay job history)    │<─────│          │
  └──────────────────────┘         └─────────────────────────┘      └──────────┘
```

---

## 4. Embedding Flow Diagram

### 4.1 Complete Embedding Lifecycle

```
                    ┌──────────────────────────────────────────────────┐
                    │              EMBEDDING LIFECYCLE                  │
                    │                                                   │
  ═══ WRITE ═══════│═══════════════════════════════════════════════════│
                    │                                                   │
  Artifact Created  │  1. Build embed text                             │
  (any source)      │     embedText = title + " " + content           │
       │            │                 + " " + tags.join(" ")           │
       v            │                                                   │
  ┌──────────────┐  │  2. Generate embedding                          │
  │ VertexAI     │  │     embedding = VertexAIEmbeddings              │
  │ Embeddings   │  │       .embedQuery(embedText)                    │
  │ text-005     │  │     // returns number[768]                      │
  │ 768 dims     │  │                                                   │
  └──────┬───────┘  │  3. Store                                       │
         │          │                                                   │
         v          │   ┌──────────────────────────────────────────┐   │
  ┌──────────────┐  │   │  PostgreSQL + pgvector                    │   │
  │ Repository   │  │   │  Native vector(768) column                │   │
  │ .create()    │──┼──>│  Stored as pgvector literal:              │   │
  │              │  │   │  '[0.01,-0.03,0.05,...]'::vector          │   │
  └──────────────┘  │   └──────────────────────────────────────────┘   │
                    │                                                   │
  ═══ READ ════════│═══════════════════════════════════════════════════│
                    │                                                   │
  User Query        │  1. Embed query                                  │
       │            │     queryEmb = VertexAIEmbeddings                │
       v            │       .embedQuery("add pagination")              │
  ┌──────────────┐  │                                                   │
  │ VertexAI     │  │  2. Find similar (via SimilarityProvider)       │
  │ Embeddings   │  │                                                   │
  └──────┬───────┘  │   ┌──────────────────────────────────────────┐   │
         │          │   │  PgVectorSimilarityProvider                │   │
         v          │   │  (all environments)                        │   │
  ┌──────────────┐  │   │                                            │   │
  │ Similarity   │  │   │  SQL query:                                │   │
  │ Provider     │──┼──>│  SELECT *, 1 - (embedding <=> $1::vector)  │   │
  │ .findSimilar │  │   │    AS similarity                           │   │
  │ ()           │  │   │  FROM memory_artifacts                     │   │
  └──────┬───────┘  │   │  ORDER BY embedding <=> $1::vector         │   │
         │          │   └──────────────────────────────────────────┘   │
         v          │                                                   │
  Scored results    │  3. Score: similarityBoost = (cos > 0.7)        │
  with similarity   │     ? round(cos * 50) : 0                       │
  boost applied     │                                                   │
                    │                                                   │
  ═══ FALLBACK ════│═══════════════════════════════════════════════════│
                    │                                                   │
  No VertexAI?      │  Artifacts stored without embedding (null).      │
  (no credentials)  │  Retrieval uses text match + tag match +         │
                    │  metadata scoring only. Less precise but works.  │
                    │                                                   │
                    └──────────────────────────────────────────────────┘
```

---

## 5. Scope Decision Tree

### 5.1 How Scope Is Determined on Write

```
  Memory being created
       │
       ├── Source = 'auto' (distillation pipeline)?
       │   │
       │   └── scope = 'repo' (ALWAYS)
       │       repoId = state.selectedRepo
       │       ownerUserId = session user
       │       *** NEVER auto-creates org scope ***
       │
       ├── Source = 'explicit' (chat command)?
       │   │
       │   ├── Type = 'preference'?
       │   │   └── scope = 'user'
       │   │       ownerUserId = current user
       │   │
       │   ├── Command says "for org"?
       │   │   └── scope = 'org'
       │   │       orgId = 'default'
       │   │
       │   ├── Command says "for <repo>"?
       │   │   └── scope = 'repo'
       │   │       repoId = <specified repo>
       │   │
       │   └── No target specified?
       │       └── scope = 'repo'
       │           repoId = current selectedRepo
       │
       └── Source = 'admin' (admin UI)?
           │
           └── Admin explicitly selects scope
               ├── scope = 'user' + picks userId
               ├── scope = 'repo' + picks repoId
               └── scope = 'org' (with confirmation warning)
                   "Org memories are visible across ALL repos.
                    Only use for cross-repo knowledge."
```

### 5.2 How Scope Filters Retrieval

```
  retrieveMemories(query, { userId: 'ashish', repoId: 'mithril', orgId: 'default' })
       │
       │   ┌─────────────────────────────────────────────────────────────┐
       │   │ Stage 1: GUARDRAILS (base score: 100)                      │
       ├──>│ WHERE (scope='repo' AND repo_id='mithril')                 │
       │   │    OR (scope='org' AND org_id='default')                   │
       │   └─────────────────────────────────────────────────────────────┘
       │
       │   ┌─────────────────────────────────────────────────────────────┐
       │   │ Stage 2: FACTS (base score: 80)                            │
       ├──>│ WHERE (scope='repo' AND repo_id='mithril')                 │
       │   │    OR (scope='org' AND org_id='default')                   │
       │   └─────────────────────────────────────────────────────────────┘
       │
       │   ┌─────────────────────────────────────────────────────────────┐
       │   │ Stage 3: PATTERNS (base score: 70)                         │
       ├──>│ WHERE scope='repo' AND repo_id='mithril'                   │
       │   └─────────────────────────────────────────────────────────────┘
       │
       │   ┌─────────────────────────────────────────────────────────────┐
       │   │ Stage 4: EPISODIC (base score: 50)                         │
       ├──>│ WHERE scope='repo' AND repo_id='mithril'                   │
       │   └─────────────────────────────────────────────────────────────┘
       │
       │   ┌─────────────────────────────────────────────────────────────┐
       │   │ Stage 5: PREFERENCES (base score: 20)                      │
       └──>│ WHERE scope='user' AND owner_user_id='ashish'              │
           └─────────────────────────────────────────────────────────────┘
```

---

## 6. Retrieval Scoring Breakdown

### 6.1 Score Computation for a Single Artifact (Updated Feb 2026)

```
  Artifact: episodic "JWT Token Validation Failure"
  Query:    "token validation issue"
  Context:  repoId='aura', userId='ashish'

  ┌──────────────────────────────────────────────────────────┐
  │              WEIGHTED ADDITIVE SCORING                    │
  │              (Optimized for Semantic Relevance)           │
  │                                                           │
  │  Cosine Similarity (70% weight - PRIMARY SIGNAL)          │
  │    cosine(queryEmb, artifactEmb) = 0.702                  │
  │    0.7 × 0.702                      = 0.491               │
  │  ──────────────────────────────────────────              │
  │  Quality Score (10% weight)                              │
  │    source:auto×conf(0.95)           = 0.66               │
  │    0.1 × 0.66                       = 0.066              │
  │  ──────────────────────────────────────────              │
  │  Success Boost (10% weight)                              │
  │    successCount: 0 uses             = 0                 │
  │    0.1 × 0                          = 0                 │
  │  ──────────────────────────────────────────              │
  │  Status Multiplier (5% weight)                           │
  │    status:active                    = 1.0               │
  │    0.05 × 1.0                       = 0.05              │
  │  ──────────────────────────────────────────              │
  │  Recency Factor (5% weight)                              │
  │    daysSince: 0 days, halfLife: 90d = 1.0              │
  │    0.05 × 1.0                       = 0.05              │
  │  ════════════════════════════════════════════            │
  │  TOTAL SCORE                        = 0.657              │
  │                                                           │
  │  Key Change: Cosine (0.702) is now 70% of final score    │
  │  (was 50%), making semantic relevance the primary signal  │
  │                                                           │
  └──────────────────────────────────────────────────────────┘
```

### 6.2 Weighted Scoring Formula (Updated Feb 2026)

**New 5-Factor Weighted Additive Formula:**

```
  score = 0.7 × cosine
        + 0.1 × qualityScore
        + 0.1 × successBoost
        + 0.05 × statusMult
        + 0.05 × recencyFactor
```

| Factor | Weight | Description | Range |
|--------|--------|-------------|-------|
| **Cosine Similarity** | **70%** | PRIMARY: pgvector embedding similarity | 0.0-1.0 |
| **Quality Score** | 10% | source × confidence (admin:1.0, auto:0.7) | 0.0-1.0 |
| **Success Boost** | 10% | Usage count normalized (max at 5+ uses) | 0.0-1.0 |
| **Status Mult** | 5% | Lifecycle: active:1.0, deprecated:0.2, archived:0.05 | 0.05-1.0 |
| **Recency Factor** | 5% | Exponential decay: 0.5^(days/halfLife) | 0.0-1.0 |

**Fallback (no embedding):**
- When query embedding generation fails, uses metadata-only scoring
- Baseline cosine = 1.0, so metadata multipliers determine ranking
- Less precise but graceful degradation

```

---

## 7. Database ER Diagram

```
  ┌───────────────────────────────────────┐
  │       memory_artifacts                │
  ├───────────────────────────────────────┤
  │ PK  id              TEXT              │
  │     type            TEXT              │──── 'episodic'|'pattern'|'guardrail'|
  │     scope           TEXT              │     'fact'|'preference'
  │     owner_user_id   TEXT (null)       │
  │     repo_id         TEXT (null)       │
  │     org_id          TEXT              │
  │     title           TEXT              │
  │     content         TEXT              │
  │     tags            JSONB             │
  │     evidence        JSONB             │
  │     derived_from    JSONB             │──── references other artifact IDs
  │     conflicts_with  JSONB             │──── references other artifact IDs
  │     confidence      DOUBLE PRECISION  │
  │     validated       BOOLEAN           │
  │     success_count   INTEGER           │
  │     last_used_at    TIMESTAMPTZ (null)│
  │     created_at      TIMESTAMPTZ       │
  │     updated_at      TIMESTAMPTZ       │
  │     status          TEXT              │──── 'active'|'deprecated'|'archived'
  │     source          TEXT              │──── 'auto'|'explicit'|'admin'
  │     embedding       vector(768) (null)│──── pgvector native type
  └───────────────────────────────────────┘
              ^
              │ promoted_to_fact_id
              │
  ┌──────────────────────────────────────┐
  │       fact_candidates                │
  ├──────────────────────────────────────┤
  │ PK  id                  TEXT         │
  │     statement           TEXT         │
  │     scope               TEXT         │
  │     repo_id             TEXT         │
  │     supporting_sessions JSONB        │──── array of thread IDs
  │     first_seen_at       TIMESTAMPTZ  │
  │     promoted_to_fact_id TEXT         │──── FK to memory_artifacts.id
  │     created_at          TIMESTAMPTZ  │
  └──────────────────────────────────────┘
         Promoted when supporting_sessions.length >= 3

  ┌──────────────────────────────────────┐
  │       pattern_candidates             │
  ├──────────────────────────────────────┤
  │ PK  id                  TEXT         │
  │     signature           TEXT         │──── hash of similar episodes
  │     supporting_episodes JSONB        │──── array of episode IDs
  │     proposal            JSONB        │──── {name, template, desc}
  │     validated           BOOLEAN      │
  │     created_at          TIMESTAMPTZ  │
  └──────────────────────────────────────┘
         Promoted when validated by admin OR 3+ episodes

  ┌──────────────────────────────────────┐
  │       memory_events                  │
  ├──────────────────────────────────────┤
  │ PK  id              TEXT             │
  │     event_type      TEXT             │──── 'artifact_created', 'fact_promoted',
  │     payload         JSONB            │     'artifact_updated', 'decay_run', etc.
  │     created_at      TIMESTAMPTZ      │
  └──────────────────────────────────────┘
         Audit trail for all memory operations
```

---

## 8. Integration Points Diagram

### 8.1 Coding Subgraph Integration

```
  Coding Subgraph (existing flow)
  ═══════════════════════════════════════════════════════════

  START
    │
    v
  ┌──────────┐     ┌──────────────────────────────────────┐
  │ research │────>│ NEW: Query LTM for:                  │
  │          │<────│  - Similar implementations (episodic) │
  └────┬─────┘     │  - Relevant patterns                 │
       │           │  - Guardrails for scope areas         │
       v           │  - Known facts about codebase area    │
  ┌──────────┐     └──────────────────────────────────────┘
  │   plan   │────> NEW: Include patterns as reference implementations
  └────┬─────┘
       v
  ┌────────────────┐
  │ buildContext   │
  └────┬───────────┘
       v
  ┌────────────────┐     ┌──────────────────────────────────┐
  │ generateCode   │────>│ NEW: Include in prompt:           │
  │                │     │  - Guardrails as constraints      │
  └────┬───────────┘     │  - Preferences as style guides    │
       │                 └──────────────────────────────────┘
       v
  ┌────────────────┐
  │ applyPatch     │
  │ validate       │
  │ ... (existing) │
  └────┬───────────┘
       v
  ┌──────────┐
  │   ship   │
  └────┬─────┘
       v
  ┌──────────────┐     ┌──────────────────────────────────────┐
  │ storeMemory  │────>│ MODIFIED: Call runDistillation()     │
  │              │     │  instead of simple storeSuccess()    │
  └──────────────┘     │  Runs full distillation pipeline     │
                       └──────────────────────────────────────┘
```

### 8.2 QA Subgraph Integration

```
  QA Subgraph (existing flow)
  ═══════════════════════════════════════════════════════════

  START
    │
    v
  ┌──────────────┐     ┌──────────────────────────────────────┐
  │ buildContext  │────>│ NEW: Retrieve from LTM:              │
  │              │<────│  - Facts for grounded answers         │
  └──────┬───────┘     │  - Episodic memories for context     │
         │             │  - Guardrails as constraints          │
         v             └──────────────────────────────────────┘
  ┌──────────────┐
  │ confidence   │
  │ check >=0.7  │
  └──────┬───────┘
         v
  ┌──────────────┐     ┌──────────────────────────────────────┐
  │generateAnswer│────>│ NEW: Include facts in prompt          │
  │              │     │  for grounded, accurate answers       │
  └──────┬───────┘     └──────────────────────────────────────┘
         v
  ┌──────────────┐
  │ addCitations │
  └──────────────┘
```

### 8.3 Intent Analyzer Integration (Explicit Commands)

```
  Router Graph
  ═══════════════════════════════════════════════════════════

  User Message
    │
    v
  ┌──────────────────┐
  │  Intent Analyzer  │
  │                  │
  │  Check order:    │
  │  1. Memory save  │     ┌──────────────────────────────┐
  │     command?     │────>│ Memory Command Parser        │
  │     "save as.."  │     │  Parse type, target, content │
  │     "remember.." │     │  Create artifact directly    │
  │                  │     │  Respond with confirmation   │
  │  2. Forget/decay │     └──────────────────────────────┘
  │     command?     │     ┌──────────────────────────────┐
  │     "forget.."   │────>│ Forget Command Handler       │
  │     "run decay"  │     │  Archive / batch deprecate / │
  │     "show health"│     │  run decay / show health     │
  │                  │     └──────────────────────────────┘
  │  3. LLM intent   │
  │     classification│
  │     - qa          │
  │     - coding      │
  └──────────────────┘

  Both memory save and forget commands short-circuit to END
  without LLM classification (pattern-matched via regex).
```

---

## 9. Fact Candidate Promotion Flow

```
  Session 1                  Session 2                  Session 3
  ┌──────────────┐          ┌──────────────┐          ┌──────────────┐
  │ Distillation │          │ Distillation │          │ Distillation │
  │              │          │              │          │              │
  │ Learning:    │          │ Learning:    │          │ Learning:    │
  │ "API uses    │          │ "cursor-based│          │ "pagination  │
  │  cursor      │          │  pagination  │          │  uses cursor │
  │  pagination" │          │  for API"    │          │  tokens"     │
  └──────┬───────┘          └──────┬───────┘          └──────┬───────┘
         │                         │                         │
         v                         v                         v
  ┌──────────────┐          ┌──────────────┐          ┌──────────────┐
  │ Normalize    │          │ Normalize    │          │ Normalize    │
  │ statement    │          │ statement    │          │ statement    │
  └──────┬───────┘          └──────┬───────┘          └──────┬───────┘
         │                         │                         │
         v                         v                         v
  ┌──────────────┐          ┌──────────────┐          ┌──────────────┐
  │ No existing  │          │ Match found! │          │ Match found! │
  │ candidate    │          │ Update       │          │ 3 sessions!  │
  │              │          │ supporting   │          │ PROMOTE to   │
  │ CREATE new   │          │ sessions     │          │ fact artifact│
  │ candidate    │          │ [s1, s2]     │          │              │
  │ sessions:[s1]│          │              │          │ Create       │
  └──────────────┘          └──────────────┘          │ MemoryArtifact
                                                      │ type='fact'  │
                                                      │ confidence=  │
                                                      │  0.85        │
                                                      └──────────────┘
```

---

## 10. Memory Decay & Forgetting

The forgetting system uses **dual criteria** (time + success count) to determine decay eligibility. Memories that are frequently used by the LLM are protected from decay regardless of age.

### 10.1 Decay Rules per Type

```
  ┌────────────────┬──────────────────┬──────────────────┬──────────────────┐
  │  Type          │  Deprecate After │  Archive After   │  Min Success     │
  │                │  (days inactive) │  (days inactive) │  Count to Protect│
  ├────────────────┼──────────────────┼──────────────────┼──────────────────┤
  │  episodic      │       90         │      180         │        1         │
  │  pattern       │      180         │      270         │        2         │
  │  guardrail     │      365         │      455         │        0         │
  │  fact          │      365         │      455         │        0         │
  │  preference    │      365         │      455         │        0         │
  └────────────────┴──────────────────┴──────────────────┴──────────────────┘

  Dual Criteria: artifact is eligible for decay ONLY if
    daysSinceLastActivity >= TTL  AND  successCount < minSuccessCount

  Guardrails/facts/preferences have minSuccessCount=0, so they decay by
  time alone. Episodic/pattern memories are protected when actively used.
```

### 10.2 Health Score Calculation

```
  calculateHealth(artifact)
  ═════════════════════════

  Input: MemoryArtifact (type, lastUsedAt, updatedAt, createdAt, successCount)

  ┌──────────────────────────────────────────────────────────────┐
  │  1. Determine last activity date                             │
  │     lastActivity = lastUsedAt ?? updatedAt ?? createdAt      │
  │                                                              │
  │  2. Calculate days since last activity                       │
  │     daysSinceUse = floor((now - lastActivity) / 86400000)    │
  │                                                              │
  │  3. Base health (linear decay toward archive TTL)            │
  │     baseHealth = 100 - (daysSinceUse / archiveAfterDays)*100 │
  │                                                              │
  │  4. Success boost (rewards frequent usage)                   │
  │     successBoost = min(20, successCount * 5)                 │
  │                                                              │
  │  5. Final health                                             │
  │     health = clamp(round(baseHealth + successBoost), 0, 100) │
  │                                                              │
  │  6. Protection check                                         │
  │     protected = successCount >= minSuccessCount              │
  │                 && minSuccessCount > 0                        │
  └──────────────────────────────────────────────────────────────┘

  Output: ArtifactHealth {
    health,            // 0-100 percentage
    daysSinceUse,      // days since last activity
    ttl,               // archive TTL for this type
    protected,         // true if protected by usage
    willDeprecateIn,   // days until deprecation (null if protected)
    willArchiveIn,     // days until archival (null if protected)
  }
```

### 10.3 Success Count Tracking

Success count is incremented when a retrieved memory is actually fed into an LLM prompt (not just retrieved). This ensures only memories that actively contribute to responses are protected.

```
  Consumption Points (where successCount is incremented)
  ══════════════════════════════════════════════════════

  1. QA Subgraph: buildContext node
     └── retrieveMemories() -> artifacts fed into QA prompt
         └── repo.incrementSuccessCount(artifact.id)

  2. Coding Subgraph: buildResearchContext (context-manager)
     └── retrieveMemories() -> artifacts fed into research prompt
         └── repo.incrementSuccessCount(artifact.id)

  3. Coding Subgraph: buildPlanContext (context-manager)
     └── guardrails/facts injected into planning prompt
         └── repo.incrementSuccessCount(artifact.id)

  Note: incrementSuccessCount also updates last_used_at timestamp,
  which resets the decay timer for the artifact.
```

### 10.4 Pattern-Guardrail Conflict Detection

The decay job includes a conflict detection pass that identifies patterns contradicting guardrails. Conflicting patterns are deprecated to avoid suggesting practices that violate safety rules.

```
  detectConflicts(patterns[], guardrails[])
  ═════════════════════════════════════════

  For each (pattern, guardrail) pair:

  ┌──────────────────────────────────────────────────────────┐
  │  1. Scope check: same org AND (guardrail is org-scoped   │
  │     OR pattern shares same repoId)                       │
  │                                                          │
  │  2. Tag overlap: at least one shared tag required         │
  │     (topical relevance gate)                             │
  │                                                          │
  │  3. Semantic conflict detection:                          │
  │     Pattern says "always" + Guardrail says "never/don't" │
  │     Pattern says "never"  + Guardrail says "always/must" │
  │     Pattern says "skip"   + Guardrail says "always/must" │
  │                                                          │
  │  Result: { patternId, guardrailId, reason }              │
  │  Action: Conflicting pattern is deprecated               │
  └──────────────────────────────────────────────────────────┘
```

### 10.5 Decay Job Flow

```
  Decay Job (three trigger modes)
  ═══════════════════════════════

  Triggers:
    1. Admin UI: "Run Decay Job" button with dry-run toggle
    2. Chat:     "run decay" / "run decay job" / "run memory decay"
    3. API:      POST /api/v0/memory/jobs/decay { dryRun: true|false }

  ┌──────────────────────────────────────────────────────────────┐
  │                                                              │
  │  1. Load all active artifacts                                │
  │                                                              │
  │  2. For each artifact, evaluate dual criteria:               │
  │     ┌────────────────────────────────────────────────────┐   │
  │     │ shouldDeprecate(artifact)?                          │   │
  │     │   days >= deprecateAfterDays AND                   │   │
  │     │   successCount < minSuccessCount                   │   │
  │     │   YES -> status = 'deprecated'                     │   │
  │     └────────────────────────────────────────────────────┘   │
  │     ┌────────────────────────────────────────────────────┐   │
  │     │ shouldArchive(artifact)?                            │   │
  │     │   days >= archiveAfterDays AND                     │   │
  │     │   successCount < minSuccessCount                   │   │
  │     │   YES -> status = 'archived'                       │   │
  │     └────────────────────────────────────────────────────┘   │
  │                                                              │
  │  3. Conflict detection pass:                                 │
  │     Load active patterns + guardrails                        │
  │     detectConflicts(patterns, guardrails)                    │
  │     Deprecate conflicting patterns                           │
  │                                                              │
  │  4. Log all transitions to memory_events                     │
  │                                                              │
  │  5. Return summary:                                          │
  │     { deprecated, archived, conflicts, healthScores }        │
  │                                                              │
  │  GET handler: Returns decay job history from memory_events   │
  └──────────────────────────────────────────────────────────────┘
```

### 10.6 Chat-Based Forget Commands

```
  User Chat                     Intent Analyzer              Forget Command Handler
  ┌──────────────────┐         ┌──────────────────┐         ┌──────────────────────┐
  │ "run decay"      │         │ parseForgetCmd() │         │ handleForgetCommand()│
  │ "forget memory   │──msg──> │ Check BEFORE LLM │──cmd──> │                      │
  │  abc123"         │         │ classification   │         │ Actions:             │
  │ "show memory     │         │                  │         │  forget: archive ID  │
  │  health"         │         │ Short-circuits   │         │  archive-deprecated  │
  │ "forget all      │         │ to END if match  │         │  run-decay           │
  │  deprecated"     │         └──────────────────┘         │  show-health         │
  └──────────────────┘                                      └──────────┬───────────┘
                                                                       │
                                                                       v
                                                            ┌──────────────────────┐
                                                            │ Command({ goto: END, │
                                                            │   update: { result } │
                                                            │ })                   │
                                                            └──────────────────────┘

  Supported commands:
    "forget memory <id>"          → Archive specific artifact
    "delete memory <id>"          → Archive specific artifact
    "remove memory <id>"          → Archive specific artifact
    "forget all deprecated"       → Batch archive all deprecated
    "archive deprecated memories" → Batch archive all deprecated
    "run decay"                   → Execute full decay job
    "run memory decay"            → Execute full decay job
    "run decay job"               → Execute full decay job
    "show memory health"          → Return top-10 at-risk memories
    "memory health"               → Return top-10 at-risk memories
    "list decaying memories"      → Return top-10 at-risk memories
```

### 10.7 Health API

```
  GET /api/v0/memory/health
  ═════════════════════════

  Query params:
    type      — filter by artifact type
    sortBy    — 'health' (ascending) or 'daysSinceUse' (descending)
    limit     — max items (default 50)
    offset    — pagination offset

  Response: {
    items: [{
      artifact,        // full MemoryArtifact
      health,          // 0-100
      daysSinceUse,    // days
      ttl,             // archive TTL
      protected,       // boolean
      willDeprecateIn, // days or null
      willArchiveIn,   // days or null
    }],
    total,             // total count
    decayRules,        // DECAY_RULES config for UI display
  }
```

### 10.8 Admin Forgetting Panel

```
  Admin UI (/admin/memory)
  ════════════════════════

  ┌──────────────────────────────────────────────────────────────┐
  │  Memory Forgetting Panel                                     │
  │                                                              │
  │  ┌──────────┐  ┌──────────┐  ┌──────────┐                  │
  │  │ Active   │  │Deprecated│  │ Archived │   Status Cards    │
  │  │   42     │  │    5     │  │    12    │                   │
  │  └──────────┘  └──────────┘  └──────────┘                   │
  │                                                              │
  │  Decay Rules (collapsible)                                   │
  │  ┌────────────┬──────────┬─────────┬──────────┐             │
  │  │ Type       │ Deprec.  │ Archive │ Min Uses │             │
  │  │ episodic   │  90d     │  180d   │    1     │             │
  │  │ pattern    │ 180d     │  270d   │    2     │             │
  │  │ guardrail  │ 365d     │  455d   │    0     │             │
  │  │ fact       │ 365d     │  455d   │    0     │             │
  │  │ preference │ 365d     │  455d   │    0     │             │
  │  └────────────┴──────────┴─────────┴──────────┘             │
  │                                                              │
  │  Memory Health (sorted by health ascending)                  │
  │  ┌──────────────────────────────────────────────┐           │
  │  │ [guardrail] "Never skip auth"  ████░░ 68%   │           │
  │  │ [episodic]  "Fixed login bug"  ██░░░░ 32%   │           │
  │  │ [pattern]   "Always skip test" █░░░░░ 15%   │           │
  │  └──────────────────────────────────────────────┘           │
  │                                                              │
  │  [Run Decay Job]  ☐ Dry Run                                 │
  │                                                              │
  │  Job History (collapsible)                                   │
  │  └── 2026-02-10: deprecated 3, archived 1, conflicts 0     │
  │  └── 2026-02-08: deprecated 1, archived 0, conflicts 1     │
  └──────────────────────────────────────────────────────────────┘
```

---

## 11. File Structure Summary

```
src/agents/services/memory/         (memory system root)
├── index.ts                        Async getRepository() singleton
├── checkpointer.ts                 PostgresSaver (langgraph-checkpoint-postgres)
├── types.ts                        MemoryArtifact, FactCandidate, etc.
├── db/
│   ├── connection.ts               pg.Pool singleton + getDatabaseUrl()
│   ├── schema.ts                   PostgreSQL DDL (JSONB, TIMESTAMPTZ, vector)
│   ├── repository.ts               Async MemoryRepository class
│   └── migrations.ts               Migration runner (schema_migrations table)
├── retriever.ts                    Staged retrieval + scoring
├── similarity.ts                   SimilarityProvider + PgVectorSimilarityProvider
├── tag-extractor.ts                Auto-extract tags from content
├── distillation/
│   ├── pipeline.ts                 runDistillation() function
│   ├── distill-episode.ts          LLM episode extraction
│   ├── extract-facts.ts            Fact extraction
│   ├── store-fact-candidates.ts    Candidate management
│   ├── extract-guardrail.ts        Guardrail extraction
│   └── check-pattern.ts            Pattern detection
├── decay/
│   ├── config.ts                   DecayRule per type + DECAY_RULES
│   ├── health.ts                   calculateHealth(), shouldDeprecate/Archive()
│   ├── conflict-detector.ts        detectConflicts() pattern vs guardrail
│   └── index.ts                    Barrel export
└── commands/
    ├── memory-command-parser.ts    Parse save + forget chat commands
    ├── handle-memory-command.ts    Execute save commands
    └── handle-forget-command.ts    Execute forget/decay/health commands

src/app/api/v0/memory/              (REST API)
├── route.ts                        List + create
├── [id]/route.ts                   Get/update/delete
├── search/route.ts                 Search with scoring
├── candidates/route.ts             List candidates
├── promote/route.ts                Promote candidate
├── jobs/route.ts                   Decay job (POST) + job history (GET)
└── health/route.ts                 Health scores for all active memories

src/app/admin/memory/page.tsx       Admin page
src/components/admin/memory/        Admin components
├── memory-explorer.tsx
├── memory-detail.tsx
├── candidates-list.tsx
├── memory-stats.tsx
├── memory-create-form.tsx
└── memory-forgetting-panel.tsx     Health viz, decay controls, job history
```

---

> **Next**: See [memory-system-tracker.md](./memory-system-tracker.md) for detailed implementation tasks with delegation markers.
