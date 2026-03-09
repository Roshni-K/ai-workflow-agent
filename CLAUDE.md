# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

AURA (Autonomous UI Rendering Agent) is a production-ready AI agent platform built with LangGraph and Google Vertex AI. It demonstrates enterprise-grade patterns for building AI-powered development tools with graph-based workflow orchestration.

**Key Architecture:**

- **LangGraph-powered workflows** with subgraph composition (router → qa/coding subgraphs)
- **TypeScript with ES modules** - Full type safety, ES2022 target
- **Next.js 15 App Router** with Server-Sent Events for real-time streaming
- **Google Vertex AI integration** for LLM (Gemini) and vector search
- **Human-in-the-loop (HITL)** patterns using LangGraph's interrupt() API
- **Dual state schemas** - Zod for main graph (Studio compatibility), Annotation for subgraphs

## Critical Build and Development Commands

### Development Servers

```bash
# Start Next.js dev server (UI + API endpoints on port 3000)
npm run dev

# Start LangGraph Studio (development UI on port 2024)
npm run dev:studio
```

**Important:** The project has **two development modes**:

- `npm run dev` - Next.js server with UI and API routes (primary development)
- `npm run dev:studio` - LangGraph Studio for graph visualization and debugging

### Building the Project

```bash
# Build Next.js application (for production)
npm run build

# Start production server
npm start

# Type checking only (no output)
npm run typecheck
```

### Testing

```bash
# Run test suite (Vitest)
npm test

# Type check
npm run typecheck

# Lint
npm run lint

# Format code
npm run format
```

**Test Location:** Tests go in `src/tests/**/*.{test,spec}.ts`

## Architecture Patterns

### Graph-Based State Management

AURA uses **two state definition patterns** depending on the graph:

**1. Zod Schema (Main Router Graph)** - For LangGraph Studio compatibility:

```typescript
import { MessagesZodState } from '@langchain/langgraph';
import { z } from 'zod';

const MainStateSchema = z.object({
  messages: MessagesZodState.shape.messages, // ✅ Enables Studio chat mode
  query: z.string().default(''),
  threadId: z.string().default(''),
});

const graph = new StateGraph(MainStateSchema)
  .addNode('nodeName', nodeFunction)
  .compile({ checkpointer });
```

**2. Annotation API (Subgraphs)** - For advanced state reducers:

```typescript
import { Annotation } from '@langchain/langgraph';

const State = Annotation.Root({
  // Append reducer - for accumulating arrays
  messages: Annotation<BaseMessage[]>({
    reducer: (existing, newMessages) => [...(existing || []), ...newMessages],
    default: () => [],
  }),

  // Replace reducer - for single values
  phase: Annotation<string>({
    reducer: (_, value) => value,
    default: () => 'initial',
  }),
});
```

**Critical Reducer Types:**

- **Replace**: `(_, value) => value` - For single values (phase, retryCount)
- **Append**: `(curr, val) => [...curr, ...val]` - For lists (messages, files)
- **Merge**: `(curr, val) => ({...curr, ...val})` - For objects
- **Accumulate**: `(curr, val) => curr + val` - For strings (scratchpad)

**When to use which:**

- Use **Zod** for the main router graph (required for LangGraph Studio chat mode)
- Use **Annotation** for subgraphs with complex state reducers (QA, Coding)

### Subgraph Composition

The router graph (`src/agents/graphs/router.ts`) composes two subgraphs:

1. **Q&A Subgraph** (`src/agents/graphs/qa/`) - Answers questions about code
2. **Coding Subgraph** (`src/agents/graphs/coding/`) - Makes code changes with validation

**Flow:** `intentAnalyzer` node uses `Command` API to route directly to subgraphs (no conditional edges needed).

### Human-in-the-Loop (HITL)

AURA uses LangGraph's `interrupt()` API for human approval workflows:

- **Intent clarification**: In `intentAnalyzer` node when user query is ambiguous
- **Code review**: In coding subgraph before applying changes
- **Resume pattern**: Use `Command({ resume: userResponse })` to continue after interrupt

See `src/agents/utils/graph-utils.ts:resumeFromInterrupt()` for implementation.

### Path Aliases

TypeScript path aliases are configured in `tsconfig.json`:

```typescript
import { LLMService } from '@/agents/services/llm';
import { buildQAGraph } from '@/agents/graphs/qa';
import { logger } from '@/agents/utils/logger';
```

**Path alias pattern:** `@/*` maps to `./src/*`

This means any path under `src/` can be imported with the `@/` prefix:

- `@/agents/*` - Agent logic (graphs, nodes, services, tools, utils)
- `@/app/*` - Next.js app router pages and API routes
- `@/components/*` - React UI components
- `@/lib/*` - Shared utilities and constants

### UI Architecture (Next.js + React)

The frontend is built with Next.js 15 App Router:

**Key UI Components:**

- `src/components/chat/` - Main chat UI with SSE streaming (re-exported via `chat-interface.tsx`)
- `src/components/interrupt-prompt.tsx` - HITL approval UI with plan visualization
- `src/components/theme-provider.tsx` - Dark/light theme management (next-themes)
- `src/components/ui/*` - Shadcn UI components (Radix UI + Tailwind)

**Theming:**

- Uses class-based dark mode via Tailwind CSS
- Theme toggle via AURA logo click (header)
- System theme detection on first visit
- Persistent preference to localStorage
- CSS variables in `src/app/globals.css` define color palette

**Text Constants:**
All user-facing text strings are centralized in `src/lib/constants/texts.ts` for maintainability and consistency.

```typescript
// Always use this import pattern for text constants
import * as texts from '@/lib/constants/texts';

// Then reference like this
<h1>{texts.CHAT_WELCOME_HEADING}</h1>
<p>{texts.CHAT_WELCOME_DESCRIPTION}</p>
```

**SSE Streaming Pattern:**

```typescript
const response = await fetch('/api/v0/agent/chat', {
  method: 'POST',
  headers: { Accept: 'text/event-stream' },
  body: JSON.stringify({ query, threadId }),
});

const reader = response.body?.getReader();
const decoder = new TextDecoder();

// Parse SSE format: "event: type\ndata: {...}\n\n"
// Handle interrupt events: __interrupt__ field in data
// Handle custom messages: { type: 'custom', content: '...' }
```

## Service Layer Architecture

Services follow these patterns:

1. **Stateful services use classes** - `LLMService`, `MemoryService`, `ContextManager`, `ValidationService`, `HITLService`
2. **Stateless logic uses functions** - `classifyIntent()`, `rankByScore()`
3. **Services are API-exposable** - Designed to be consumed externally

**Service Location:** `src/agents/services/<service-name>/index.ts` with `types.ts` and `README.md`

## Graph Node Structure

Each graph (qa/coding) follows this structure:

```
src/agents/graphs/<graph-name>/
├── index.ts       # Graph builder with StateGraph
├── state.ts       # State schema using Annotation.Root
└── (nodes are in src/agents/nodes/<graph-name>/)
```

**Node Implementation Pattern:**

```typescript
// Nodes are async functions that take state and return partial updates
export async function myNode(state: typeof MyState.State): Promise<Partial<typeof MyState.State>> {
  // Process state
  // Return only fields that changed
  return {
    phase: 'nextPhase',
    messages: [new HumanMessage('update')],
  };
}
```

## LangGraph CLI Deployment

The project uses `langgraph.json` to define deployable graphs:

```json
{
  "graphs": {
    "aura": "./src/agents/graphs/router.ts:buildMainGraph"
  }
}
```

**Note:** The current `langgraph.json` references `./src/graphs/index.ts` which needs to be updated to `./src/agents/graphs/router.ts`.

**Build command:** `npx @langchain/langgraph-cli build -t aura-agent`

This creates a Docker image suitable for deploying to LangGraph Cloud or self-hosted environments.

## Environment Configuration

**Required Environment Variables:**

```bash
# API Server
PORT=8123
LANGGRAPH_API_URL=http://localhost:8123

# LLM Provider (choose one)
OPENAI_API_KEY=...           # For OpenAI models

# Optional: LangSmith tracing
LANGSMITH_API_KEY=...
LANGSMITH_TRACING=true
```

**GCP Configuration (if using Vertex AI):**
See `.env.example` for GOOGLE*CLOUD_PROJECT, GOOGLE_APPLICATION_CREDENTIALS, VECTOR_SEARCH*\* variables.

## Node Implementation Patterns

### Q&A Subgraph Nodes (4 nodes)

1. `buildContext` - Build initial context from memory
2. `expandContext` - Add more context if confidence is low
3. `generateAnswer` - LLM generates answer
4. `addCitations` - Format response with provenance

### Coding Subgraph Nodes (12 nodes)

Graph node names (as registered in the graph):

1. `researchCode` - Analyze codebase
2. `planSteps` - Create implementation plan with HITL approval
3. `buildContext` - Build context for current step
4. `generateCode` - LLM generates code with tool calling
5. `applyPatch` - Write files to sandbox workspace
6. `showSandboxChanges` - Display diff of sandbox changes
7. `updateTodo` - Mark task complete, advance step index
8. `validate` - Run lint/tsc/tests on all files
9. `reviewValidation` - Review validation results (uses interrupt())
10. `checkRetry` - Passthrough node for retry logic routing
11. `updateErrors` - Handle validation failures
12. `hitl` - Human approval gate for max retries exceeded
13. `ship` - Create PR/commit artifacts

Node implementation files are in `src/agents/nodes/coding/`.

## Common Development Patterns

### Adding a New Service

1. Create directory: `src/agents/services/<service-name>/`
2. Add files: `index.ts`, `types.ts`, `README.md`
3. Export from `src/agents/services/index.ts`
4. Use path alias: `import { MyService } from '@/agents/services/my-service'`

### Adding a New Graph Node

1. Create node file: `src/agents/nodes/<graph-name>/<node-name>.ts`
2. Implement as async function taking state, returning partial state
3. Register in graph builder: `.addNode('nodeName', nodeFunction)`
4. Add edges in graph builder

### Working with Prompts

Prompts are first-class artifacts in the `src/agents/prompts/` directory as markdown files:

- `intent.md`, `intent-analysis.md` - Intent classification prompts
- `research.md`, `research-node.md` - Codebase research prompts
- `plan.md`, `plan-node.md` - Implementation planning prompts
- `code-generation.md`, `code-analysis.md` - Code generation prompts
- `qa.md` - Q&A workflow prompts
- `validation/` - Validation-related prompts (subdirectory)

Load prompts using utility functions from `@/agents/utils` or inline in nodes.

## Git Workflow

### Commit Messages

When creating commits, **do not include** the co-authored message or Claude attribution. Use standard commit message format:

```bash
# Good commit message format
git commit -m "feat: Add user authentication module

- Implement JWT token generation
- Add login/logout endpoints
- Create auth middleware"

# Do NOT include:
# 🤖 Generated with Claude Code
# Co-Authored-By: Claude <noreply@anthropic.com>
```

Follow conventional commit format:

- `feat:` - New features
- `fix:` - Bug fixes
- `refactor:` - Code refactoring
- `docs:` - Documentation updates
- `test:` - Test additions/updates
- `chore:` - Maintenance tasks

## API Endpoints

**Base URL:** `http://localhost:3000/api/v0`

### Agent Chat (SSE Streaming)

```bash
POST /api/v0/agent/chat
Content-Type: application/json
Accept: text/event-stream

{
  "query": "How does authentication work?",
  "threadId": "optional-thread-id"
}
```

### Resume After Interrupt

```bash
POST /api/v0/agent/resume
Content-Type: application/json
Accept: text/event-stream

{
  "threadId": "thread-id",
  "userResponse": "approve" | "feedback" | custom string
}
```

### Agent Status

```bash
GET /api/v0/agent/status/:threadId
```

### Health Check

```bash
GET /ok
```

## Key Dependencies

- **@langchain/langgraph** `^1.0.2` - Graph workflow orchestration
- **@langchain/langgraph-cli** `^1.0.4` - LangGraph Studio dev tools
- **@langchain/langgraph-checkpoint-postgres** `^1.0.0` - PostgreSQL-backed graph checkpointer
- **@langchain/google-vertexai** `^1.0.3` - Vertex AI integration
- **pg** `^8.18.0` - PostgreSQL client (async, pooled)
- **next** `^15.0.3` - Full-stack React framework
- **next-themes** - Dark/light theme support
- **zod** `^3.25.76` - Schema validation
- **vitest** `^4.0.3` - Testing framework
- **typescript** `^5.7.3` - Type system

## Debugging Tips

1. **LangGraph Studio** - Run `npm run dev:studio` to visualize graph execution in real-time (port 2024)
2. **Enable LangSmith tracing** - Set `LANGSMITH_TRACING=true` for cloud-based execution visualization
3. **Inspect graph state** - Use checkpointer to retrieve state at any point via `/api/v0/agent/status/:threadId`
4. **Stream mode** - The API uses `streamMode: ['updates', 'custom']` for both state updates and custom messages
5. **Browser DevTools** - Monitor SSE events in Network tab (EventStream) for real-time debugging

## Common Pitfalls

1. **State schema mismatch** - Main router uses Zod schema, subgraphs use Annotation API. Don't mix them.
2. **Studio chat mode** - Must use `MessagesZodState.shape.messages` in main graph for LangGraph Studio compatibility
3. **State reducer confusion** - In Annotation-based graphs, always use appropriate reducer (replace/append/merge)
4. **Interrupt handling** - When using `interrupt()`, must resume with `Command({ resume: value })`
5. **API versioning** - Current API is at `/api/v0`, not `/api/v1`
6. **Theme toggle** - Click the AURA logo in header to toggle dark/light theme (no visual indicator by design)

## Documentation References

- **Architecture Details**: `docs/architecture.md` - Comprehensive technical architecture
- **Setup Guide**: `README.md` - Getting started and API usage
- **Service READMEs**: Each service has `src/agents/services/<name>/README.md` with implementation guidance.
