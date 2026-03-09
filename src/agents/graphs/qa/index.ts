/**
 * Q&A Subgraph Definition
 *
 * Implements the Q&A flow from the mermaid diagram using LangGraph StateGraph.
 */

import { StateGraph, START, END, type BaseCheckpointSaver } from '@langchain/langgraph';
import { QAState } from './state';
import { buildContextNode } from '@/agents/nodes/qa/buildContext';
import { generateAnswerNode } from '@/agents/nodes/qa/generateAnswer';
import { expandContextNode } from '@/agents/nodes/qa/expandContext';
import { addCitationsNode } from '@/agents/nodes/qa/addCitations';
import { formatResultNode } from '@/agents/nodes/qa/formatResult';
import { saveToMemoryNode } from '@/agents/nodes/qa/saveToMemory';
import { getCheckpointer } from '@/agents/services/memory/checkpointer';
import { traceNode } from '@/agents/services/tracing';

/**
 * Confidence check routing
 *
 * Routes to generateAnswer if confidence >= 0.7, otherwise to expandContext
 */
function shouldExpandContext(state: typeof QAState.State): string {
  return state.confidence >= 0.7 ? 'generateAnswer' : 'expandContext';
}

/**
 * Build Q&A Subgraph
 *
 * Flow:
 * START → buildContext → [confidence check] → generateAnswer → addCitations → formatResult → END
 *                       ↓ (if low confidence)
 *                    expandContext → generateAnswer
 *
 * @param checkpointer - Optional checkpointer for state persistence.
 *                       If not provided, uses default MemorySaver.
 *                       When using langgraph-cli, checkpointer is auto-provided.
 */
export async function buildQAGraph(checkpointer?: BaseCheckpointSaver) {
  const graph = new StateGraph(QAState)
    // Add nodes with node-tracing
    .addNode('buildContext', traceNode(buildContextNode, 'qaBuildContext'))
    .addNode('expandContext', traceNode(expandContextNode, 'expandContext'))
    .addNode('generateAnswer', traceNode(generateAnswerNode, 'generateAnswer'))
    .addNode('addCitations', traceNode(addCitationsNode, 'addCitations'))
    .addNode('formatResult', traceNode(formatResultNode, 'formatResult'))
    .addNode('saveToMemory', traceNode(saveToMemoryNode, 'qaSaveToMemory'))

    // Define flow
    .addEdge(START, 'buildContext')
    .addConditionalEdges('buildContext', shouldExpandContext, {
      generateAnswer: 'generateAnswer',
      expandContext: 'expandContext',
    })
    .addEdge('expandContext', 'generateAnswer')
    .addEdge('generateAnswer', 'addCitations')
    .addEdge('addCitations', 'formatResult')
    .addEdge('formatResult', 'saveToMemory')
    .addEdge('saveToMemory', END);

  return graph.compile({
    checkpointer: checkpointer ?? await getCheckpointer(),
  });
}
