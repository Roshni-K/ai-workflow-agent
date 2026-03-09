import { ValidationResult } from '@/agents/services';
import { StreamMessageType, type PRStatus } from '@/lib/types/messages';
import * as texts from '@/lib/constants/texts';

/** Minimal type for validation error message formatting */
interface ValidationErrorMsg {
  message: string;
}

/**
 * Format validation errors for professional display
 * Transforms raw error messages like "src/path/file.ts:18:13 - 'CustomEvent' is not defined"
 * into a structured, readable format
 */
function formatValidationErrors(errors: ValidationErrorMsg[]): string {
  if (!errors || errors.length === 0) {
    return 'Unknown validation error';
  }

  const formattedErrors = errors.map((err) => {
    const message = err.message || '';

    // Parse error message format: "file:line:col - message" or just "message"
    const match = message.match(/^(.+?):(\d+):(\d+)\s*-\s*(.+)$/);

    if (match) {
      const [, filePath, line, col, errorMsg] = match;
      // Extract just the filename from the path
      const fileName = filePath.split('/').pop() || filePath;
      return `• ${errorMsg.trim()}\n  └─ ${fileName}:${line}:${col}`;
    }

    // If no file/line info, just return the message
    return `• ${message}`;
  });

  return formattedErrors.join('\n');
}

// Helper function to extract content from LangGraph updates
export function extractContentFromUpdate(update: unknown | [unknown, unknown]): string {
  // Handle subgraph streaming format: [namespace, data]
  // e.g., [['coding:task_id'], { research: {...} }]
  if (Array.isArray(update) && update.length === 2) {
    const [, data] = update;
    if (data && typeof data === 'object') {
      return extractFromNodeOutputs(data);
    }
  }

  // Handle regular update format (non-subgraph)
  if (update && typeof update === 'object' && !Array.isArray(update)) {
    return extractFromNodeOutputs(update);
  }

  return '';
}

// Helper to extract content from node outputs object
export function extractFromNodeOutputs(data: unknown): string {
  if (!data || typeof data !== 'object') {
    return '';
  }

  if (typeof data === 'string') {
    return data;
  }

  const dataObj = data as Record<string, unknown>;

  if (dataObj.content && typeof dataObj.content === 'string') {
    return dataObj.content;
  }

  if (dataObj.data && typeof dataObj.data === 'object' && dataObj.data !== null) {
    const nestedData = dataObj.data as Record<string, unknown>;
    if (nestedData.content && typeof nestedData.content === 'string') {
      return nestedData.content;
    }
  }

  // Check for node-specific outputs from coding graph
  // LangGraph with streamMode: 'updates' returns { [nodeName]: nodeOutput }
  for (const key of Object.keys(dataObj)) {
    const nodeOutput = dataObj[key];

    if (nodeOutput && typeof nodeOutput === 'object') {
      const nodeObj = nodeOutput as Record<string, unknown>;

      // Skip QA subgraph state updates — the answer is already delivered
      // via the 'qa-answer' custom message in formatResult node.
      // Without this, resume after saveToMemory re-emits the full answer.
      if (key === 'qa' || key === 'saveToMemory') {
        continue;
      }

      // Check for content fields
      if (nodeObj.content && typeof nodeObj.content === 'string') {
        return nodeObj.content;
      }
      if (nodeObj.output && typeof nodeObj.output === 'string') {
        return nodeObj.output;
      }
      if (nodeObj.result) {
        if (typeof nodeObj.result === 'string') {
          return nodeObj.result;
        }
        const resultObj = nodeObj.result as Record<string, unknown>;
        if (resultObj.answer && typeof resultObj.answer === 'string') {
          return resultObj.answer;
        }
      }

      // Check for ship results (PR data)
      if (key === 'ship') {
        const prDraft = nodeObj.prDraft as Record<string, unknown> | undefined;

        if (nodeObj.shipMessage && typeof nodeObj.shipMessage === 'string') {
          const status = (nodeObj.shipStatus as string) === 'error' ? 'error' : 'success';
          return JSON.stringify({
            type: StreamMessageType.PR_RESULT,
            data: {
              title: (prDraft?.title as string) || 'Pull Request',
              url: (prDraft?.url as string) || '',
              description: prDraft?.description as string | undefined,
              status: status as PRStatus,
              message: nodeObj.shipMessage,
            },
          });
        }
        if (prDraft && prDraft.url && typeof prDraft.url === 'string') {
          return JSON.stringify({
            type: StreamMessageType.PR_RESULT,
            data: {
              title: (prDraft.title as string) || 'Pull Request',
              url: prDraft.url,
              description: prDraft.description as string | undefined,
              status: 'success' as PRStatus,
              message: 'Pull request created successfully',
            },
          });
        }
        if (prDraft) {
          return `✅ ${texts.CHAT_STATUS_SHIP_READY}`;
        }
      }

      // Check for validation results
      if (key === 'validate' && nodeObj.validationResult) {
        const result = nodeObj.validationResult as ValidationResult;
        if (result.passed) {
          return `✅ ${texts.CHAT_STATUS_VALIDATION_PASSED}`;
        } else {
          const formattedErrors = formatValidationErrors(result.errors);
          return JSON.stringify({
            type: StreamMessageType.VALIDATION_ERROR,
            data: {
              title: 'Validation Failed',
              errors: formattedErrors,
            },
          });
        }
      }

      // Check for patch info in applyPatch
      if (key === 'applyPatch' && nodeObj.currentPatch) {
        const currentPatch = nodeObj.currentPatch as Record<string, unknown>;
        const files = Array.isArray(currentPatch.files) ? currentPatch.files : [];
        const fileCount = files.length;
        return `📝 Applied changes to ${fileCount} file${fileCount !== 1 ? 's' : ''}`;
      }
    }
  }

  return '';
}
