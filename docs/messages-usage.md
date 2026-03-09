# Using Messages in LangGraph States

## Overview

All three states (MainState, QAState, CodingState) now include a `messages` field that automatically maintains conversation history.

## State Structure

Each state now has:
```typescript
messages: Annotation<BaseMessage[]>({
  reducer: (existing: BaseMessage[], newMessages: BaseMessage[]) => {
    return [...(existing || []), ...newMessages];
  },
  default: () => [],
})
```

**Key Features:**
- ✅ **Automatic Appending**: New messages are automatically appended to existing messages
- ✅ **Type-Safe**: Uses LangChain's `BaseMessage` types
- ✅ **Persistent**: Messages persist across graph executions via checkpointer
- ✅ **Reducer Pattern**: Properly handles state updates

## Message Types

Import from `@langchain/core/messages`:

```typescript
import {
  HumanMessage,
  AIMessage,
  SystemMessage,
  type BaseMessage,
} from '@langchain/core/messages';
```

### Message Types:
- **HumanMessage** - User input
- **AIMessage** - AI responses
- **SystemMessage** - System prompts/instructions
- **FunctionMessage** - Tool/function results
- **ToolMessage** - Tool invocation results

## Usage in Nodes

### Example 1: Adding User Query as HumanMessage

```typescript
// src/nodes/qa/buildContext.ts
import { HumanMessage } from '@langchain/core/messages';
import type { QAStateType } from '@/graphs/qa/state.js';

export async function buildContextNode(state: QAStateType) {
  // Add user query to messages if not already present
  const messages = state.messages || [];

  // Add the query as a human message
  const newMessages = [
    new HumanMessage(state.query)
  ];

  // ... build context logic ...

  return {
    messages: newMessages, // Will be appended to existing messages
    contextBundle: { /* ... */ },
    confidence: 0.8,
  };
}
```

### Example 2: Adding AI Response

```typescript
// src/nodes/qa/generateAnswer.ts
import { AIMessage } from '@langchain/core/messages';
import type { QAStateType } from '@/graphs/qa/state.js';

export async function generateAnswerNode(state: QAStateType) {
  // Generate answer using LLM
  const llm = getLLMService();
  const answer = await llm.generate(state.contextBundle);

  // Add AI response to messages
  const aiMessage = new AIMessage(answer);

  return {
    answer,
    messages: [aiMessage], // Appended automatically
  };
}
```

### Example 3: Using Message History in Prompts

```typescript
// src/nodes/coding/generateCode.ts
import { HumanMessage, AIMessage, SystemMessage } from '@langchain/core/messages';
import type { CodingStateType } from '@/graphs/coding/state.js';

export async function generateCodeNode(state: CodingStateType) {
  const llm = getLLMService();

  // Build messages array for LLM
  const systemPrompt = new SystemMessage(
    'You are an expert code generator. Generate code based on the plan.'
  );

  // Use existing conversation history
  const conversationMessages = state.messages || [];

  // Add current context as human message
  const currentInstruction = new HumanMessage(
    `Generate code for step ${state.currentStepIndex + 1}:\n${JSON.stringify(state.plan.steps[state.currentStepIndex])}`
  );

  // Invoke LLM with full conversation context
  const response = await llm.invoke([
    systemPrompt,
    ...conversationMessages,
    currentInstruction,
  ]);

  // Add AI response to state
  return {
    currentPatch: response.content,
    messages: [currentInstruction, new AIMessage(response.content)],
  };
}
```

### Example 4: Using Message Utilities

```typescript
import { createHumanMessage, createAIMessage, getLastMessages } from '@/utils/messages.js';
import type { QAStateType } from '@/graphs/qa/state.js';

export async function someNode(state: QAStateType) {
  // Get last 5 messages for context window management
  const recentMessages = getLastMessages(state.messages, 5);

  // Create messages easily
  const userMsg = createHumanMessage(state.query);
  const systemMsg = createSystemMessage('You are a helpful assistant.');

  // ... process ...

  const responseMsg = createAIMessage('Response text');

  return {
    messages: [userMsg, responseMsg],
  };
}
```

## Message Flow Example

Here's how messages flow through a Q&A graph execution:

```typescript
// Initial invocation
const result = await qaGraph.invoke({
  query: "What is LangGraph?",
  threadId: "thread-123",
  messages: [], // Empty initially
});

// After buildContext node:
// messages = [
//   HumanMessage("What is LangGraph?")
// ]

// After generateAnswer node:
// messages = [
//   HumanMessage("What is LangGraph?"),
//   AIMessage("LangGraph is a framework for building...")
// ]

// After addCitations node:
// messages = [
//   HumanMessage("What is LangGraph?"),
//   AIMessage("LangGraph is a framework for building..."),
//   AIMessage("[Citations: ...]")
// ]
```

## Follow-up Questions

When a user asks a follow-up question, the previous messages are already in state:

```typescript
// Second invocation on same thread
const result2 = await qaGraph.invoke({
  query: "How do I create a node?",
  threadId: "thread-123", // Same thread
  // messages will be loaded from checkpointer automatically!
});

// The node receives:
// messages = [
//   HumanMessage("What is LangGraph?"),
//   AIMessage("LangGraph is a framework..."),
//   AIMessage("[Citations: ...]"),
//   // New messages will be appended here
// ]
```

## Best Practices

### 1. **Always Return Messages in Nodes**

Even if a node doesn't interact with the LLM, consider logging its activity:

```typescript
export async function validateNode(state: CodingStateType) {
  const validation = await runValidation(state.currentPatch);

  return {
    validationResult: validation,
    messages: [
      new AIMessage(`Validation ${validation.passed ? 'passed' : 'failed'}: ${validation.message}`)
    ],
  };
}
```

### 2. **Use System Messages for Instructions**

```typescript
const systemMsg = new SystemMessage(`
  You are a Q&A assistant. Follow these rules:
  1. Be concise
  2. Cite sources
  3. Admit uncertainty
`);
```

### 3. **Manage Context Window**

For long conversations, use the utility functions:

```typescript
import { getLastMessages, estimateTokenCount } from '@/utils/messages.js';

const recentMessages = getLastMessages(state.messages, 10);
const tokenCount = estimateTokenCount(recentMessages);

if (tokenCount > 3000) {
  // Summarize or truncate
}
```

### 4. **Preserve Message Order**

The reducer automatically preserves order by appending:

```typescript
// ✅ Good - messages appended in order
return { messages: [msg1, msg2, msg3] };

// ❌ Bad - don't manipulate existing array
state.messages.push(newMsg); // Don't mutate!
```

### 5. **Log Important Actions**

```typescript
return {
  prDraft: draft,
  messages: [
    new AIMessage('Created PR draft with 3 file changes'),
    new AIMessage(`Files modified: ${draft.files.join(', ')}`)
  ],
};
```

## Testing with Messages

```typescript
import { HumanMessage, AIMessage } from '@langchain/core/messages';
import { buildContextNode } from '@/nodes/qa/buildContext.js';

describe('buildContextNode', () => {
  it('should add user query to messages', async () => {
    const input = {
      query: 'Test query',
      threadId: 'test-1',
      messages: [],
    };

    const result = await buildContextNode(input);

    expect(result.messages).toHaveLength(1);
    expect(result.messages[0]).toBeInstanceOf(HumanMessage);
    expect(result.messages[0].content).toBe('Test query');
  });

  it('should preserve existing messages', async () => {
    const existingMsg = new AIMessage('Previous response');

    const input = {
      query: 'Follow-up query',
      threadId: 'test-1',
      messages: [existingMsg],
    };

    const result = await buildContextNode(input);

    // Messages should be appended (by reducer)
    expect(result.messages).toHaveLength(1); // Only returns new messages
  });
});
```

## API Integration

### Streaming Messages

```typescript
// src/api/routes/agent.ts
export async function chatHandler(req, res) {
  res.setHeader('Content-Type', 'text/event-stream');

  for await (const chunk of streamQuery(req.body.query, req.body.threadId)) {
    // Stream message updates
    if ('messages' in chunk) {
      const latestMessage = chunk.messages[chunk.messages.length - 1];
      res.write(`data: ${JSON.stringify({
        type: 'message',
        content: latestMessage.content
      })}\n\n`);
    }
  }
}
```

## Summary

✅ **Messages are now integrated** into all three states
✅ **Automatic appending** via reducer pattern
✅ **Type-safe** with LangChain message types
✅ **Utility functions** available in `src/utils/messages.ts`
✅ **Conversation history** maintained across executions
✅ **Compatible** with LLM invocations

Start using messages in your nodes to build conversational, context-aware agents!
