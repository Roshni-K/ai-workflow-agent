/**
 * Context Manager Types
 *
 * Type definitions for context manager configuration and internal types.
 *
 * @module types
 */

/**
 * Snippet candidate during context gathering phase
 * Used by the context agent graph for accumulating and filtering snippets
 *
 * @internal
 */
export interface SnippetCandidate {
  /** Unique identifier for this snippet */
  id: string;

  /** The actual content/text of the snippet */
  content: string;

  /** Relevance score (0..1) based on keyword matching with query */
  relevance: number;

  /** Source tool that retrieved this snippet (e.g., 'read_file', 'grep') */
  source: string;

  /** Estimated token count for budget tracking */
  tokens: number;

  /** Structured metadata from tool results (file paths, line numbers, etc.) */
  metadata?: {
    file_path?: string;
    start_line?: number;
    end_line?: number;
    chunk_type?: string;
    function_name?: string;
    class_name?: string;
    distance?: number;
  };
}

export type ContextStage = 'research' | 'plan' | 'implement' | 'qa';

/**
 * Execution flow decisions for conditional routing
 * Type-safe alternatives to string-based routing
 */
export enum FlowDecision {
  CONTINUE = 'continue',
  FINALIZE = 'finalize',
  SUMMARIZE = 'summarize',
  EXECUTE_TOOLS = 'execute_tools',
}
