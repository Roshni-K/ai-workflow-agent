/**
 * NODE 2: generateAnswer
 *
 * LLM CALL
 * llm.invoke promptText
 * Output: answer, messages
 * WRITE: STM append message
 */

import type { QAStateType } from '@/agents/graphs/qa/state';
import { createLLMAgent } from '@/agents/services/llm';
import { HumanMessage, AIMessage } from '@langchain/core/messages';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { QA_CONFIG } from '@/agents/config';
import { traceAgent } from '@/agents/services/tracing';
import { NODE_NAMES } from '@/agents/services/tracing/constants';
import { ProgressTracker } from '@/agents/utils/progress-tracker';
import { StatusIcon } from '@/agents/utils/status-writer';
import * as texts from '@/lib/constants/texts';

/**
 * Generate answer using LLM
 *
 * Takes the context bundle's prompt text and invokes the LLM to generate
 * a clear, code-backed answer to the user's question.
 *
 * State updates:
 * - answer: Raw LLM-generated markdown answer
 * - messages: Conversation history (HumanMessage + AIMessage)
 *
 * Next node: addCitations (to add provenance links)
 */
export async function generateAnswerNode(
  state: QAStateType,
  config?: LangGraphRunnableConfig
): Promise<Partial<QAStateType>> {
  const tracker = new ProgressTracker(
    config,
    `qa_generate_${state.threadId}`,
    texts.PROGRESS_QA_GENERATE_RUNNING,
    StatusIcon.ANALYZE
  );

  if (!state.contextBundle) {
    console.error('[QA Node] generateAnswer: No context bundle available');
    return {
      answer: 'Error: No context available to answer the question.',
      messages: [
        new AIMessage('Error: No context available to answer the question.'),
      ],
    };
  }

  const llmId = tracker.start(texts.PROGRESS_QA_GENERATE_LLM, {
    model: QA_CONFIG.MODEL,
    temperature: QA_CONFIG.TEMPERATURE,
    snippetsInContext: state.contextBundle.snippets.length,
  });

  try {
    // Create LLM agent for Q&A
    const baseAgent = createLLMAgent({
      model: QA_CONFIG.MODEL,
      temperature: QA_CONFIG.TEMPERATURE,
    });

    // Wrap agent with tracing for observability
    const agent = traceAgent(baseAgent as { invoke: (...args: unknown[]) => Promise<unknown> }, {
      nodeName: NODE_NAMES.QA_GENERATE_ANSWER,
    });

    // Invoke LLM with context
    const result = await agent.invoke({
      messages: [new HumanMessage(state.contextBundle.promptText)],
      ...(config && { configurable: config.configurable })
    }, config);

    // Extract answer from result
    const resultObj = result as Record<string, unknown>;
    if (!('messages' in resultObj) || !Array.isArray(resultObj.messages) || resultObj.messages.length === 0) {
      throw new Error(
        'Unexpected agent response format: expected non-empty messages array. ' +
        `Received: ${JSON.stringify(result, null, 2)}`
      );
    }

    const lastMessage = resultObj.messages[resultObj.messages.length - 1];
    const answer = lastMessage?.content?.toString()?.trim() || 'No answer generated.';

    tracker.complete(llmId);

    return {
      answer,
      messages: [
        new HumanMessage(state.query),
        new AIMessage(answer),
      ],
    };
  } catch (error) {
    console.error('[QA Node] generateAnswer error:', error);
    tracker.fail(llmId, {
      error: error instanceof Error ? error.message : String(error),
    });
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return {
      answer: `Error generating answer: ${errorMessage}`,
      messages: [
        new AIMessage(`Error generating answer: ${errorMessage}`),
      ],
    };
  }
}
