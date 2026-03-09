/**
 * NODE 5: formatResult
 *
 * Transform Q&A state into QAResult format for main router
 * Output: result (QAResult)
 */

import type { QAStateType } from '@/agents/graphs/qa/state';
import type { QAResult, Citation } from '@/agents/types/contracts';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { StreamMessageType, StatusIcon } from '@/lib/types/messages';

/**
 * Format Q&A result for main router
 *
 * Transforms the Q&A state into a standardized QAResult that the main
 * router graph can consume and return to the UI.
 */
export async function formatResultNode(
  state: QAStateType,
  config?: LangGraphRunnableConfig
): Promise<Partial<QAStateType>> {
  console.log(`[QA Node] formatResult: Formatting result for output`);

  const writer = (config as { writer?: (data: unknown) => void } | undefined)?.writer;

  if (!state.citedAnswer) {
    console.warn('[QA Node] formatResult: No cited answer available');
    return {
      result: {
        answer: state.answer || 'No answer generated.',
        citations: [],
        confidence: state.confidence || 0,
        sources: [],
      },
    };
  }

  // Extract citations from context bundle
  const citations: Citation[] = [];

  if (state.contextBundle) {
    state.contextBundle.snippets.forEach((snippet) => {
      const file = snippet.provenance.source.file;
      const lineRange = snippet.provenance.source.line_range;

      if (file) {
        citations.push({
          text: snippet.content.substring(0, 100) + '...', // First 100 chars
          source: file,
          lineRange,
        });
      }
    });
  }

  // Build QAResult
  const result: QAResult = {
    answer: state.citedAnswer,
    citations,
    confidence: state.confidence || 0,
    sources: state.contextBundle?.snippets || [],
  };

  console.log(
    `[QA Node] formatResult complete. Citations: ${citations.length}, Confidence: ${result.confidence.toFixed(2)}`
  );

  // Send the final formatted answer to the UI via custom message with Q&A flag
  if (writer) {
    writer({
      type: 'qa-answer', // StreamMessageType.QA_ANSWER
      content: state.citedAnswer,
      isQAAnswer: true,
    });

    // Send success status
    writer({
      type: StreamMessageType.STATUS,
      status: 'success',
      message: 'Answer ready',
      icon: StatusIcon.SUCCESS,
    });
  }

  return { result };
}
