/**
 * Q&A Subgraph Utilities
 *
 * Pure helper functions for Q&A nodes
 */

import type { RankedSnippet } from '@/agents/types/contracts';

/**
 * Format answer with citations
 *
 * Adds source references and provenance to the answer
 */
export function formatWithCitations(_answer: string, _snippets: RankedSnippet[]): string {
  // TODO: Implement citation formatting
  // Example output:
  // The function foo() does X [1]
  //
  // References:
  // [1] src/services/foo.ts:42

  throw new Error('formatWithCitations not implemented');
}

/**
 * Extract key terms from query
 *
 * Used for better retrieval
 */
export function extractKeyTerms(_query: string): string[] {
  // TODO: Implement key term extraction
  // Use NLP or simple regex to extract important terms

  throw new Error('extractKeyTerms not implemented');
}
