# LLM Service

Simple LLM agent creation using LangChain's `createAgent` with ChatVertexAI.

## Overview

The LLM service provides a single function `createLLMAgent()` that creates LangGraph agents with ChatVertexAI model. Services add their own tools and middleware as needed.

## Usage

### Basic Agent Creation

```typescript
import { createLLMAgent } from '@/services/llm';

const agent = createLLMAgent({
  systemPrompt: "You are a helpful coding assistant",
  temperature: 0.7
});

const result = await agent.invoke({
  messages: [{ role: "user", content: "How does authentication work?" }]
});
```

### With Tools

```typescript
import { createLLMAgent } from '@/services/llm';
import { retrievalTool, searchTool } from './tools';

const agent = createLLMAgent({
  systemPrompt: "You answer code questions using retrieval and search",
  tools: [retrievalTool, searchTool],
  temperature: 0.7
});

const result = await agent.invoke({
  messages: [{ role: "user", content: "Find all authentication-related files" }]
});
```

### With Middleware

```typescript
import { createLLMAgent } from '@/services/llm';
import { piiRedactionMiddleware, rateLimitMiddleware } from '@langchain/core';

const agent = createLLMAgent({
  systemPrompt: "You help with sensitive data",
  middleware: [
    piiRedactionMiddleware({ piiType: "email", strategy: "redact" }),
    rateLimitMiddleware({ maxCalls: 100, windowMs: 60000 })
  ],
  temperature: 0.5
});
```

## API Reference

### `createLLMAgent(options)`

Creates a LangGraph agent with ChatVertexAI model.

**Options:**
- `model?: string` - Model identifier (default: `gemini-2.5-flash`)
- `temperature?: number` - Response randomness (default: `0.7`)
- `systemPrompt?: string` - System prompt for agent behavior
- `tools?: any[]` - Array of tools the agent can use
- `middleware?: any[]` - Array of middleware for intercepting calls
- `agentConfig?: Record<string, any>` - Additional LangChain agent config

**Returns:** LangGraph agent ready to invoke

**Example:**
```typescript
const agent = createLLMAgent({
  model: 'gemini-1.5-pro',
  systemPrompt: "You are an expert code reviewer",
  tools: [lintTool, formatTool],
  temperature: 0.3
});
```

## Authentication

Uses GCP service account credentials from:
1. `credentials.json` in project root
2. `GOOGLE_APPLICATION_CREDENTIALS` environment variable

The credential manager automatically loads and provides credentials to ChatVertexAI.

## Available Models

- `gemini-2.5-flash` - Fast, efficient (default)
- `gemini-1.5-pro` - More capable, larger context
- `gemini-1.5-flash` - Balanced performance

## LangChain Integration

This service integrates directly with LangChain's agent framework:

- **Tool Calling**: Agents automatically call tools as needed
- **Middleware**: Add PII detection, rate limiting, logging
- **Streaming**: Use `.stream()` for real-time responses
- **State**: Custom state schemas for memory
- **Structured Output**: Use `.invoke()` with schemas

## Examples

### Q&A Agent (Context Manager)

```typescript
const qaAgent = createLLMAgent({
  systemPrompt: "You answer questions about code using retrieval",
  tools: [symbolRetrieval, grepSearch, semanticSearch],
  temperature: 0.7
});
```

### Code Generation Agent (Coding Graph)

```typescript
const codeAgent = createLLMAgent({
  systemPrompt: "You generate code following best practices",
  tools: [fileReader, patchApplier],
  temperature: 0.3
});
```

### Planning Agent

```typescript
const planAgent = createLLMAgent({
  systemPrompt: "You create implementation plans",
  tools: [codebaseAnalyzer, dependencyMapper],
  temperature: 0.5
});
```

## See Also

- [LangChain createAgent docs](https://docs.langchain.com/oss/javascript/langchain/agents)
- [LangChain middleware](https://docs.langchain.com/oss/javascript/langchain/middleware)
- [ChatVertexAI docs](https://js.langchain.com/docs/integrations/chat/google_vertex_ai/)
