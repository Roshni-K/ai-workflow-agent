# Tracing Service

Centralized observability and tracing infrastructure for the agent system. Provides Langfuse integration with graceful error handling and feature flag support.

## Features

- **Graceful Error Handling**: Automatically disables tracing if Langfuse credentials are missing
- **Feature Flag Support**: Can be disabled without code changes
- **No-Op Fallbacks**: All tracing functions return no-op implementations when disabled
- **Automatic Tracing**: High-level wrappers handle all trace/span creation automatically
- **Zero Integration Effort**: Just wrap your functions/classes - no manual trace management needed

## Architecture

The tracing service uses a class-based internal architecture with a clean function-based public API:

```
tracing/
├── index.ts              # Public API (function exports)
├── service.ts            # Core TracingService class
├── client.ts             # LangfuseClient wrapper
├── types.ts              # Type definitions
├── wrappers/
│   ├── graph.ts         # Graph tracing wrapper
│   ├── node.ts          # Node tracing wrapper
│   ├── function.ts      # Function tracing wrapper
│   ├── class.ts         # Class tracing wrapper
│   └── llm.ts           # LLM tracing wrapper
├── helpers/
│   ├── extract.ts       # Trace extraction utilities
│   └── execute.ts       # Execution helpers
├── config/
│   └── nodes.ts         # Node configuration
└── adapters/
    └── vertex.ts        # Vertex AI adapter
```

## Usage

### High-Level Wrappers (Recommended)

The tracing service provides high-level wrappers that handle all trace/span creation automatically. **Use these instead of manual trace management.**

#### 1. Graph Operations (`traceGraphInvoke` / `traceGraphStream`)

For LangGraph graph invocations:

```typescript
import { traceGraphInvoke, traceGraphStream } from '@/agents/services/tracing';

import { TRACE_NAMES } from '@/agents/services/tracing/constants';

// For graph.invoke()
const result = await traceGraphInvoke(graph, input, {
  threadId,
  traceName: TRACE_NAMES.CHAT_SESSION_START,
  metadata: { operation: 'routeQuery' }
});

// For graph.stream()
for await (const chunk of traceGraphStream(graph, input, {
  threadId,
  traceName: TRACE_NAMES.CHAT_SESSION_START,
  streamMode: ['updates', 'custom'],
  subgraphs: true
})) {
  yield chunk;
}
```

#### 2. Node Tracing (`traceNode`)

For LangGraph node functions:

```typescript
import { traceNode } from '@/agents/services/tracing';

// Wrap node function
const tracedNode = traceNode(myNodeFunction, 'nodeName');

// Add to graph
graph.addNode('myNode', tracedNode);
```

#### 3. Function Tracing (`traceFunction`)

For utility functions that accept config:

```typescript
import { traceFunction } from '@/agents/services/tracing';

// Wrap utility function
export const myUtility = traceFunction(
  async (arg1: string, arg2: number, config?: LangGraphRunnableConfig) => {
    // Your business logic - no tracing code needed!
    return result;
  },
  'operation-name',
  (arg1, arg2) => ({ arg1, arg2 }) // Optional metadata extractor
);
```

#### 4. Class Tracing (`traceClass`)

For class instances:

```typescript
import { traceClass } from '@/agents/services/tracing';

// Wrap class instance
const tracedInstance = traceClass(
  new MyService(),
  { trace, sessionId, metadata },
  {
    methodName: { operationName: 'custom-name', useVertexTracing: true }
  }
);
```

#### 5. LLM Agent Tracing (`createTracedLLMAgent`)

For LLM agents with automatic callback injection:

```typescript
import { createTracedLLMAgent } from '@/agents/services/tracing';

import { NODE_NAMES } from '@/agents/services/tracing/constants';

const agent = createTracedLLMAgent({
  systemPrompt: '...',
  tools: [...],
  nodeName: NODE_NAMES.RESEARCH_CODE // Optional: for span config lookup
});

// Usage remains the same
const result = await agent.invoke({ messages }, config);
```

### Utility Functions

```typescript
import { isTracingAvailable, flushLangfuse, shutdownLangfuse } from '@/agents/services/tracing';

// Check if tracing is enabled
if (isTracingAvailable()) {
  // Tracing is enabled
}

// Flush pending traces (usually automatic, but can be called manually)
await flushLangfuse();

// Gracefully shutdown (called automatically on process exit)
await shutdownLangfuse();
```

## Configuration

### Environment Variables

```bash
# Required for tracing
LANGFUSE_SECRET_KEY=your_secret_key
LANGFUSE_PUBLIC_KEY=your_public_key
LANGFUSE_BASE_URL=https://cloud.langfuse.com  # Optional

# Tracing control
ENABLE_TRACING=true   # Explicitly enable/disable tracing
NODE_ENV=production   # Default: enabled in production, disabled in development

# Environment for UI filtering (optional)
LANGFUSE_ENVIRONMENT=production  # Optional: defaults to NODE_ENV if not set
                                  # Used to filter traces in Langfuse UI
```

**Tracing Control:**
- Enabled if: `ENABLE_TRACING=true` OR `NODE_ENV=production` (default)
- Disabled if: `ENABLE_TRACING=false` OR `NODE_ENV=development` (default)

**Environment Filtering:**
- The `environment` attribute tags all traces with the specified environment
- Set `LANGFUSE_ENVIRONMENT` to filter traces in the Langfuse UI (e.g., `development`, `staging`, `production`)
- If `LANGFUSE_ENVIRONMENT` is not set, it defaults to `NODE_ENV`

### Node Tracing Configuration

Node-level span names and metadata are configured in `config/nodes.ts`:

```typescript
export const NODE_TRACING_CONFIG = {
  'nodeName': {
    spanName: 'span-name',
    baseMetadata: { service: 'service-name' },
    getMetadata: (state) => ({ /* dynamic metadata */ }),
    llmSpanName: 'llm-span-name',
    getLLMMetadata: (state) => ({ /* LLM metadata */ }),
  },
};
```

## Graceful Degradation

If Langfuse credentials are missing:
- All tracing functions return no-op implementations
- No errors are thrown
- Application continues to work normally
- Console warnings are logged

## Best Practices

1. **Use High-Level Wrappers**: Always use `traceGraphInvoke`, `traceNode`, `traceFunction`, `traceClass`, or `createTracedLLMAgent` instead of manual trace management
2. **Automatic Tracing**: The wrappers handle trace creation, span management, error handling, and flushing automatically
3. **Zero Manual Code**: You should never need to call `createTrace`, `createSpan`, or `getOrCreateTrace` directly
4. **Node Configuration**: Register node configs in `NODE_TRACING_CONFIG` for automatic span naming and metadata

## Integration Points

- **LangGraph Graphs**: Use `traceGraphInvoke()` or `traceGraphStream()`
- **LangGraph Nodes**: Use `traceNode()` wrapper
- **Utility Functions**: Use `traceFunction()` wrapper
- **Class Instances**: Use `traceClass()` wrapper
- **LLM Agents**: Use `createTracedLLMAgent()`
- **Vertex AI Operations**: Automatically traced via `traceClass` with `useVertexTracing: true`
