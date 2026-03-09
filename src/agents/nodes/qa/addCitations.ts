/**
 * NODE 4: addCitations
 *
 * format with provenance
 * Output: citedAnswer
 * WRITE: LTM if approved
 */

import type { QAStateType } from '@/agents/graphs/qa/state';
import { AIMessage } from '@langchain/core/messages';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { ProgressTracker } from '@/agents/utils/progress-tracker';
import { StatusIcon } from '@/agents/utils/status-writer';
import * as texts from '@/lib/constants/texts';

/**
 * Add citations to the answer
 *
 * Formats the answer with source references from the context bundle.
 * Shows file paths and line ranges for each code snippet used.
 */
export async function addCitationsNode(
  state: QAStateType,
  config?: LangGraphRunnableConfig
): Promise<Partial<QAStateType>> {
  const tracker = new ProgressTracker(
    config,
    `qa_citations_${state.threadId}`,
    texts.PROGRESS_QA_CITATIONS_RUNNING,
    StatusIcon.CODE
  );

  if (!state.answer) {
    console.warn('[QA Node] addCitations: No answer available to cite');
    return { citedAnswer: '' };
  }

  if (!state.contextBundle || state.contextBundle.snippets.length === 0) {
    console.log('[QA Node] addCitations: No snippets to cite, returning answer as-is');
    tracker.addCompleted(texts.PROGRESS_QA_CITATIONS_FORMATTING, {
      citationsAdded: 0,
    });
    return {
      citedAnswer: state.answer,
      messages: [new AIMessage(state.answer)],
    };
  }

  const citationId = tracker.start(texts.PROGRESS_QA_CITATIONS_FORMATTING, {
    snippetsAvailable: state.contextBundle.snippets.length,
  });

  // Build citations section with proper formatting
  const citations: string[] = [];
  const uniqueFiles = new Map<string, { file: string; lines?: string }>();

  // Extract unique file references from snippets
  state.contextBundle.snippets.forEach((snippet) => {
    const file = snippet.provenance.source.file;
    const lineRange = snippet.provenance.source.line_range;

    if (file) {
      const fileKey = lineRange
        ? `${file}:${lineRange[0]}-${lineRange[1]}`
        : file;

      if (!uniqueFiles.has(fileKey)) {
        uniqueFiles.set(fileKey, {
          file,
          lines: lineRange ? `${lineRange[0]}-${lineRange[1]}` : undefined,
        });
      }
    }
  });

  // Format citations as clickable file references and add numbered list
  for (const [, fileInfo] of uniqueFiles) {
    const location = fileInfo.lines
      ? `\`${fileInfo.file}:${fileInfo.lines}\``
      : `\`${fileInfo.file}\``;
    citations.push(`${citations.length + 1}. ${location}`);
  }

  // Format cited answer with proper markdown sections
  let citedAnswer = state.answer;

  // Check state flag instead of string matching to avoid false positives
  if (!state.citationsAdded) {
    if (citations.length > 0) {
      citedAnswer += '\n\n---\n\n## 📚 References\n\n' + citations.join('\n');
      console.log(
        `[QA Node] addCitations complete. Added ${citations.length} citations`
      );
    } else {
      console.log('[QA Node] addCitations: No valid file references found');
    }
  } else {
    console.log('[QA Node] addCitations: Citations already added, skipping');
  }

  tracker.complete(citationId, {
    citationsAdded: citations.length,
    uniqueFiles: uniqueFiles.size,
  });

  // TODO: Store approved Q&A interactions to LTM using storeSuccess()

  return {
    citedAnswer,
    citationsAdded: true,
    messages: [new AIMessage(citedAnswer)],
  };
}
