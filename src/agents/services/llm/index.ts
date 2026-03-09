/**
 * LLM Service
 *
 * Base agent creation using pure LangGraph with ChatVertexAI.
 * Services call createLLMAgent() and add their own tools/prompts.
 */

import { StateGraph, START, END, MessagesAnnotation } from '@langchain/langgraph';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { ChatVertexAI } from '@langchain/google-vertexai';
import {
  SystemMessage,
  AIMessage,
  AIMessageChunk,
  ToolMessage,
  type BaseMessage,
} from '@langchain/core/messages';
import type { AgentOptions } from './types';
import { getVertexLabels } from '@/agents/config';
import { traceAgent } from '../tracing';
import type { WrappableAgent } from '../tracing/wrappers/llm';
import { LLM_DEFAULTS } from '@/agents/config';

/**
 * Create an LLM agent with ChatVertexAI model (Pure LangGraph)
 *
 * @param options - Agent configuration (model, tools, systemPrompt, temperature, structuredOutput, nodeName)
 * @returns Compiled LangGraph agent ready to invoke (or model with structured output if specified)
 *
 * @example
 * ```typescript
 * const agent = createLLMAgent({
 *   systemPrompt: "You answer code questions",
 *   tools: [retrievalTool, searchTool],
 *   temperature: 0.7
 * });
 *
 * const result = await agent.invoke({
 *   messages: [{ role: "user", content: "How does X work?" }]
 * });
 * ```
 *
 * @example With structured output
 * ```typescript
 * const model = createLLMAgent({
 *   systemPrompt: "Analyze intent",
 *   structuredOutput: IntentSchema,
 *   temperature: 0.3
 * });
 *
 * const result = await model.invoke([
 *   new HumanMessage("Add a button")
 * ]); // Returns parsed object directly
 * ```
 *
 * @example With tracing
 * ```typescript
 * const agent = createLLMAgent({
 *   systemPrompt: "You answer code questions",
 *   tools: [retrievalTool, searchTool],
 *   nodeName: NODE_NAMES.RESEARCH_CODE // Automatically wraps with tracing
 * });
 * ```
 */
export function createLLMAgent(options: AgentOptions = {}) {
  // Create ChatVertexAI model instance
  const chatModel = new ChatVertexAI({
    model: options.model || LLM_DEFAULTS.MODEL,
    temperature: options.temperature ?? 0.7,
    labels: getVertexLabels(),
  });

  // If structured output is specified, return model with structured output directly
  // This bypasses the agent graph and returns a simple model that outputs parsed objects
  if (options.structuredOutput) {
    // Create structured model with includeRaw to get usage_metadata from a single LLM call
    // Note: In @langchain/google-vertexai v2.x, use method: "functionCalling" for reliable JSON
    const structuredModel = chatModel.withStructuredOutput(options.structuredOutput, {
      method: "functionCalling",
      includeRaw: true,
    });

    // Return a wrapper that handles system prompt and token tracking
    // Solution: Invoke the base model first to capture usage_metadata, then parse structured output
    const baseAgent = { 
      async invoke(
        input: { messages: BaseMessage[] },
        config?: LangGraphRunnableConfig
      ) {
        const messages = options.systemPrompt
          ? [new SystemMessage(options.systemPrompt), ...input.messages]
          : input.messages;

        // Single LLM call — includeRaw gives us both the parsed output and raw AIMessage
        const response = await structuredModel.invoke(messages, config);
        const { raw, parsed: parsedOutput } = response as { raw: AIMessage; parsed: unknown };

        // Extract usage metadata from the raw AIMessage response
        const rawMessage = raw as AIMessage & { usage_metadata?: { total_tokens?: number; input_tokens?: number; output_tokens?: number } };
        const usage = rawMessage.usage_metadata ? {
          total_tokens: rawMessage.usage_metadata.total_tokens || 0,
          input_tokens: rawMessage.usage_metadata.input_tokens || 0,
          output_tokens: rawMessage.usage_metadata.output_tokens || 0,
        } : undefined;

        // Validate that we got valid structured output
        if (parsedOutput === undefined || parsedOutput === null) {
          throw new Error(
            'LLM failed to generate valid structured output. The model may have returned an invalid response format.'
          );
        }

        // Return both data and usage for cost tracking
        return {
          data: parsedOutput,
          usage,  // Properly tracked from single call
        };
      },
    };

    // If nodeName is provided, wrap with tracing
    if (options.nodeName) {
      return traceAgent(baseAgent as WrappableAgent, {
        nodeName: options.nodeName,
        traceContext: options.traceContext,
      });
    }

    return baseAgent;
  }

  const tools = options.tools || [];
  const toolsByName = Object.fromEntries(tools.map((t) => [t.name, t]));
  const modelWithTools = chatModel.bindTools(tools);

  // Helper: Check if message is AI-generated (handles both AIMessage and AIMessageChunk)
  function isAIMessageType(msg: BaseMessage): msg is AIMessage | AIMessageChunk {
    return msg instanceof AIMessage || msg instanceof AIMessageChunk;
  }

  // Node 1: Call the LLM
  // Accept config parameter to pass callbacks through to model.invoke()
  async function llmCall(
    state: typeof MessagesAnnotation.State,
    config?: LangGraphRunnableConfig
  ) {
    const messages = options.systemPrompt
      ? [new SystemMessage(options.systemPrompt), ...state.messages]
      : state.messages;

    return {
      messages: await modelWithTools.invoke(messages, config),
    };
  }

  // Node 2: Execute tools
  // Accept config parameter for future tool tracing support
  async function toolNode(
    state: typeof MessagesAnnotation.State
  ) {
    const lastMessage = state.messages.at(-1);

    if (lastMessage == null || !isAIMessageType(lastMessage)) {
      return { messages: [] };
    }

    const result: ToolMessage[] = [];
    for (const toolCall of lastMessage.tool_calls ?? []) {
      const tool = toolsByName[toolCall.name];
      if (!tool) {
        throw new Error(`Tool ${toolCall.name} not found`);
      }

      try {
        const output = await tool.invoke(toolCall.args);
        result.push(
          new ToolMessage({
            content: typeof output === 'string' ? output : JSON.stringify(output),
            tool_call_id: toolCall.id ?? '',
          })
        );
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        result.push(
          new ToolMessage({
            content: `Error executing ${toolCall.name}: ${errorMessage}`,
            tool_call_id: toolCall.id ?? '',
          })
        );
      }
    }

    return { messages: result };
  }

  // Routing function
  function shouldContinue(state: typeof MessagesAnnotation.State) {
    const lastMessage = state.messages.at(-1);

    if (lastMessage == null || !isAIMessageType(lastMessage)) {
      return END;
    }

    if (lastMessage.tool_calls && lastMessage.tool_calls.length > 0) {
      return 'toolNode';
    }

    return END;
  }

  // Build the graph (Pure LangGraph - no deprecated packages)
  const agent = new StateGraph(MessagesAnnotation)
    .addNode('llmCall', llmCall)
    .addNode('toolNode', toolNode)
    .addEdge(START, 'llmCall')
    .addConditionalEdges('llmCall', shouldContinue, ['toolNode', END])
    .addEdge('toolNode', 'llmCall')
    .compile();

  // If nodeName is provided, wrap with tracing
  if (options.nodeName) {
    return traceAgent(agent as WrappableAgent, {
      nodeName: options.nodeName,
      traceContext: options.traceContext,
    });
  }

  return agent;
}

// Export types
export * from './types';
