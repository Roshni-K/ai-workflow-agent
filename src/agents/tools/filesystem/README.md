# Code Discovery Tools

LangChain tools for code search and discovery. Built using the modern `tool` function from `@langchain/core/tools`.

## Design Philosophy (2025 Best Practices)

Following industry standards from Cursor, Copilot, and Windsurf:

- ✅ **Code Discovery**: Use grep/glob for searching and finding code
- ✅ **Parallel Execution**: Both tools support concurrent read operations
- ❌ **No Direct Writes**: Code changes go through the Patch system for validation and HITL approval
- ❌ **No Direct Reads**: Use grep to search file contents instead of raw file reads

## Available Tools

### 1. `grepTool` - Search file contents

Search for text patterns in files using regex patterns. Uses ripgrep (rg) when available for performance.

**Parameters:**
- `pattern` (required): Regex pattern to search for
- `path` (optional): Directory or file to search in
- `ignoreCase` (optional): Case-insensitive search
- `fileGlob` (optional): Filter files by pattern (e.g., `*.ts`)
- `contextLines` (optional): Lines of context around matches

**Example:**
```typescript
const result = await grepTool.invoke({
  pattern: "function.*search",
  path: "./src",
  ignoreCase: true,
  fileGlob: "*.ts",
  contextLines: 2
});
```

### 2. `globTool` - Find files by pattern

Find files matching glob patterns. Supports recursive patterns and wildcards.

**Parameters:**
- `pattern` (required): Glob pattern (e.g., `**/*.ts`, `src/**/*.{js,tsx}`)
- `path` (optional): Base directory to search from
- `ignore` (optional): Patterns to exclude (defaults: node_modules, dist, .git)
- `maxResults` (optional): Limit number of results

**Example:**
```typescript
const result = await globTool.invoke({
  pattern: "**/*.ts",
  path: "./src",
  ignore: ["**/*.test.ts"],
  maxResults: 50
});
```

## Usage with LLM Agent

### Basic Setup

```typescript
import { filesystemTools } from '@/tools/filesystem';
import { createLLMAgent } from '@/services/llm';

const agent = createLLMAgent({
  systemPrompt: "You are a helpful coding assistant with code search capabilities",
  tools: filesystemTools,
  temperature: 0.7
});

const result = await agent.invoke({
  messages: [{
    role: "user",
    content: "Find all TypeScript files that export a function named 'createAgent'"
  }]
});
```

### Example Queries

The agent can now handle queries like:

- "Find all files that import React"
- "Search for functions that use the 'useEffect' hook"
- "List all TypeScript files in the services directory"
- "Find error handling patterns in the codebase"

## Import Options

```typescript
// Import specific tools
import { grepTool, globTool } from '@/tools/filesystem';

// Import all tools as array
import { filesystemTools } from '@/tools/filesystem';

// Import from main tools index
import { filesystemTools } from '@/tools';
```

## Why No Read/Write Tools?

### No Direct File Reads
Use `grepTool` to search file contents instead. Benefits:
- Agent sees matches with context (line numbers, surrounding code)
- More efficient than reading entire files
- Pattern-based discovery aligns with how developers search code

### No Direct File Writes
Code changes use the Patch system instead. Benefits:
- Validation before applying changes (lint, typecheck, tests)
- HITL approval workflow for safety
- Atomic operations with rollback capability
- Structured diffs instead of arbitrary writes

## Architecture Integration

These tools integrate with the AURA L2 architecture:

```
User Query
    ↓
Intent Classification
    ↓
Retrieval (grep/glob) ← These tools
    ↓
Context Assembly
    ↓
Code Generation (Patch)
    ↓
Validation → HITL Approval
    ↓
Apply Changes
```

## Performance Notes

- **Parallel Execution**: Both tools can be called concurrently for faster results
- **Ripgrep**: grep tool automatically uses `rg` if available (much faster than grep)
- **Result Limits**: Use `maxResults` on glob to prevent overwhelming responses
- **Context Lines**: Keep `contextLines` small (2-3) to avoid token bloat

## Technical Details

Each tool is implemented using:
- **`tool` function** from `@langchain/core/tools` (modern API, not deprecated DynamicStructuredTool)
- **Zod schemas** for input validation with detailed descriptions
- **Comprehensive error handling** with informative messages
- **TypeScript types** for full type safety
