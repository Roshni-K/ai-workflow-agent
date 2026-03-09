# Aura Architecture

> **📖 For setup, API usage, and getting started, see [../README.md](../README.md)**

This document provides internal technical reference for developers working on AURA. It covers design principles, graph architecture, state management, and implementation patterns.

## Overview

AURA is an agentic coding assistant built with:

- **LangGraph** - Graph-based workflow orchestration with state management
- **Google Vertex AI** - LLM (Gemini Pro) and Vector Search
- **Hybrid approach** - Scripted workflow (predictable) + bounded tool calling (flexible)
- **TypeScript** - Full type safety with ES modules

## Architecture Principles

1. **Services are stateless and API-exposable** - Can be consumed externally
2. **Graphs define workflow** - Predictable, debuggable execution paths
3. **Tools enable flexibility** - LLM can call tools within nodes
4. **Classes for state, functions for logic** - Hybrid code style
5. **Prompts are first-class** - Top-level folder for prompt engineering

## Folder Structure

**This shows the actual current structure (not planned features):**

```
aura/
├── prompts/                    # LLM prompts (first-class, top-level)
│   ├── system/                # System prompts for agent behavior
│   ├── qa/                    # Q&A-specific prompts
│   ├── coding/                # Coding workflow prompts
│   ├── agents/                # Agent-specific prompts
│   ├── commands/              # Command-specific prompts
│   └── examples/              # Example prompts
│
├── src/
│   ├── graphs/                # LangGraph workflow definitions
│   │   ├── router.ts         # Main router: classifyIntent → [qa|coding]
│   │   ├── qa/               # Q&A subgraph (4 nodes)
│   │   │   ├── graph.ts      # Graph builder
│   │   │   ├── nodes.ts      # Node implementations
│   │   │   ├── state.ts      # State schema with Annotation
│   │   │   └── utils.ts      # Helper functions
│   │   └── coding/           # Coding subgraph (11 nodes)
│   │       ├── graph.ts      # Graph builder with HITL
│   │       ├── nodes.ts      # All 11 node functions
│   │       ├── state.ts      # Extended state with todos, errors
│   │       └── utils.ts      # Patch application, validation
│   │
│   ├── services/             # Stateless business logic
│   │   ├── llm/
│   │   │   ├── index.ts     # LLMService class
│   │   │   ├── types.ts     # LLM config types
│   │   │   └── README.md
│   │   ├── intent/
│   │   │   ├── index.ts     # classifyIntent() function
│   │   │   ├── types.ts     # IntentSpec, IntentType
│   │   │   └── README.md
│   │   ├── context-manager/
│   │   │   ├── index.ts     # ContextManager class
│   │   │   ├── types.ts
│   │   │   └── README.md
│   │   ├── retrieval/
│   │   │   ├── index.ts     # RetrievalService class (stub)
│   │   │   ├── types.ts
│   │   │   └── README.md
│   │   ├── memory/
│   │   │   ├── index.ts     # MemoryService class
│   │   │   ├── checkpointer.ts # LangGraph checkpointer wrapper
│   │   │   ├── types.ts
│   │   │   └── README.md
│   │   ├── ranking/
│   │   │   ├── index.ts     # rankByScore() function
│   │   │   ├── types.ts
│   │   │   └── README.md
│   │   ├── validation/
│   │   │   ├── index.ts     # ValidationService class (stub)
│   │   │   ├── types.ts
│   │   │   └── README.md
│   │   ├── hitl/
│   │   │   ├── index.ts     # HITLService class
│   │   │   ├── types.ts
│   │   │   └── README.md
│   │   └── index.ts         # Service exports
│   │
│   ├── tools/
│   │   └── index.ts          # Tool definitions (to be implemented)
│   │
│   ├── api/                  # REST API server (Express 5)
│   │   ├── server.ts         # App setup, middleware registration
│   │   ├── middleware/
│   │   │   ├── error.ts      # Error handling
│   │   │   └── auth.ts       # Authentication (stub)
│   │   └── routes/
│   │       └── agent.ts      # POST /api/agent/chat (SSE)
│   │
│   ├── cli/
│   │   ├── index.ts          # CLI entry point
│   │   └── commands/
│   │       ├── index.ts      # Command exports
│   │       └── chat.ts       # Chat command
│   │
│   ├── types/
│   │   └── contracts.ts      # Shared type definitions
│   │
│   ├── utils/
│   │   ├── logger.ts         # Structured logging
│   │   ├── errors.ts         # Error classes
│   │   ├── helpers.ts        # Helper functions
│   │   └── formatting.ts     # Output formatting
│   │
│   └── security/
│       ├── index.ts
│       └── credential-manager.ts  # GCP/GitHub credentials
│
├── docs/
│   └── architecture.md       # This file
│
├── examples/                 # Usage examples
│   └── llm-agent-usage.ts   # LLM agent example
│
├── package.json
├── tsconfig.json
├── .env.example
└── docker-compose.yml
```

**Note:** Files marked as "(stub)" have basic structure but need full implementation. The `tools/` directory contains only index.ts - specific tool implementations will be added as needed.

## Graph Architecture

### Q&A Subgraph

**Flow:** buildContext → [confidence check] → generateAnswer → addCitations

**Nodes:**

1. buildContext - Build initial context from STM + LTM
2. expandContext - Add more context if confidence low
3. generateAnswer - LLM generates answer
4. addCitations - Format with provenance

### Coding Subgraph

**Flow:** research → plan → buildContext → generateCode → validate → ...

**Nodes:** (11 total)

1. research - Analyze codebase
2. plan - Create step-by-step plan
3. buildImplementationContext - Build context for current step
4. generateCode - LLM generates code with tool access
5. applyPatch - Write files to sandbox
6. validate - Run lint + tsc + tests
7. updateTodoAfterSuccess - Mark step done
8. updateContextWithErrors - Analyze errors, retry
9. hitl - Human-in-the-loop (graph pauses)
10. incorporateHumanGuidance - Parse human feedback
11. ship - Create PR artifacts

## Services

### Stateful Services (Classes)

- **LLMService** - ChatVertexAI connection
- **MemoryService** - STM (checkpointer) + LTM (Vertex AI)
- **RetrievalService** - Vector store connection
- **ContextManager** - Caching
- **ValidationService** - Process management
- **HITLService** - Notification state

### Stateless Services (Functions)

- **classifyIntent()** - Parse user query to IntentSpec
- **rankByScore()** - Rank search results

## Memory Layer

### Short-Term Memory (STM)

- **Implementation:** LangGraph checkpointer (MemorySaver/SqliteSaver)
- **Scope:** Per thread/conversation
- **Contents:** Conversation history, task state, errors, retries

### Long-Term Memory (LTM)

- **Implementation:** Vertex AI Vector Search
- **Scope:** Cross-session persistent
- **Contents:** Successful patterns, human corrections, best practices

## Tools

Tools are LangChain `tool()` definitions that LLMs can call.

**Current status:** The `src/tools/` directory contains only `index.ts` with stub exports. Specific tool implementations (filesystem, code search, execution, git) will be added as needed during development.

**Planned tool categories:**

- **filesystem** - read, write, edit, list
- **code** - search-symbol, grep, semantic-search
- **execution** - run-command, run-tests, lint
- **git** - diff, commit, create-pr
- **analysis** - analyze-ast, find-patterns

## State Management

### Graph State Definition

States are defined using LangGraph's `Annotation` API:

```typescript
import { Annotation } from '@langchain/langgraph';
import { BaseMessage } from '@langchain/core/messages';

const CodingState = Annotation.Root({
  // Messages accumulate (append reducer)
  messages: Annotation<BaseMessage[]>({
    reducer: (current, value) => [...current, ...value],
    default: () => [],
  }),

  // RetryCount replaces (overwrite reducer)
  retryCount: Annotation<number>({
    reducer: (_, value) => value,
    default: () => 0,
  }),

  // Scratchpad accumulates (string concatenation)
  scratchpad: Annotation<string>({
    reducer: (current, value) => current + '\n' + value,
    default: () => '',
  }),

  // Phase replaces
  phase: Annotation<string>({
    reducer: (_, value) => value,
    default: () => 'research',
  }),
});
```

**Key concepts:**

- **Reducer**: Defines how state updates merge (`(current, new) => final`)
- **Default**: Factory function for initial value (prevents shared references)
- **Annotation types**: `string`, `number`, `BaseMessage[]`, custom objects

### State Reducers Pattern

| Pattern        | Reducer                              | Use Case                     |
| -------------- | ------------------------------------ | ---------------------------- |
| **Replace**    | `(_, value) => value`                | Single values (phase, count) |
| **Append**     | `(curr, val) => [...curr, ...val]`   | Lists (messages, files)      |
| **Merge**      | `(curr, val) => ({...curr, ...val})` | Objects (config)             |
| **Accumulate** | `(curr, val) => curr + val`          | Strings (scratchpad)         |
| **Max**        | `(curr, val) => Math.max(curr, val)` | Counters (max retries)       |

## Implementation Status

This is a **base setup** with stubs. Each component has:

- ✅ Folder structure
- ✅ Type definitions
- ✅ README.md with implementation guide
- ✅ Stub implementations with TODO comments

Team can now implement against this architecture.

## Development Roadmap

### Phase 1: Foundation (Current)

- [x] Project structure and TypeScript setup
- [x] LangGraph router with subgraph composition
- [x] ChatVertexAI integration
- [x] Express API with SSE streaming
- [x] Basic intent classification

### Phase 2: Core Services

- [ ] Complete retrieval service (symbol, grep, semantic)
- [ ] Context manager with caching
- [ ] Memory service with SQLite checkpointer
- [ ] Validation service (security + quality)

### Phase 3: Graph Implementation

- [ ] Q&A subgraph full implementation
- [ ] Coding subgraph research + plan nodes
- [ ] Coding subgraph generate + validate nodes
- [ ] HITL integration with notifications

### Phase 4: Tools & Integration

- [ ] Filesystem tools (read, write, edit)
- [ ] Code search tools (symbol, grep, semantic)
- [ ] Execution tools (run-command, tests, lint)
- [ ] Git tools (diff, commit, PR creation)

### Phase 5: Production Readiness

- [ ] Comprehensive test coverage
- [ ] Performance optimization
- [ ] Production checkpointer (Postgres)
- [ ] Monitoring and observability

---

**📖 For setup instructions and API usage, return to [../README.md](../README.md)**
