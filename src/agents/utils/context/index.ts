/**
 * Context Utilities
 *
 * Helper functions for context management and conversion.
 */

import type { Document } from '@langchain/core/documents';
import type { RankedSnippet } from '@/agents/types/contracts';
import type { GrepResult } from '@/agents/utils/repository-resolver';
import { randomUUID, createHash } from 'crypto';

/**
 * Convert LangChain Document to RankedSnippet
 *
 * Maps retrieval results to ContextBundle format with provenance.
 *
 * @param doc - LangChain Document from retrieval
 * @param baseScore - Base relevance score (default 0.7)
 * @returns RankedSnippet with full provenance
 */
export function convertToRankedSnippet(doc: Document, baseScore: number = 0.7): RankedSnippet {
  return {
    id: randomUUID(),
    content: doc.pageContent,
    score: baseScore,
    trust: 1.0,
    rank: 0, // Will be set by rankSnippets()
    provenance: {
      id: randomUUID(),
      source: {
        type: 'repo_file' as const,
        file:
          (doc.metadata.file_path as string | undefined) ||
          (doc.metadata.source as string | undefined) ||
          'unknown',
        line_range:
          doc.metadata.start_line && doc.metadata.end_line
            ? [doc.metadata.start_line as number, doc.metadata.end_line as number]
            : undefined,
      },
      retriever: 'embedding' as const,
      retrieved_at: new Date().toISOString(),
      content_hash: createHash('md5').update(doc.pageContent).digest('hex'),
    },
  };
}

/**
 * Extract file paths mentioned in human guidance text
 *
 * @param humanGuidance - Human feedback text
 * @returns Array of file paths mentioned in the guidance
 */
export function extractFilesFromGuidance(humanGuidance: string): string[] {
  // Direct file mentions
  const filePattern = /[\w\-./]+\.(ts|js|tsx|jsx|json|md)/g;
  const mentionedFiles = humanGuidance.match(filePattern) || [];

  // Pattern-based mentions: "follow pattern from X"
  const patternMatch = humanGuidance.match(
    /(?:follow|use|like|similar to)\s+(?:pattern|approach|style)?\s*(?:from|in|of)?\s*([\w\-./]+\.(ts|js))/i
  );

  // Review-based mentions: "check file X"
  const checkMatch = humanGuidance.match(
    /(?:check|look at|see|review)\s+(?:the\s+)?([\w\-./]+\.(ts|js|md))/i
  );

  // Combine all files and deduplicate
  const allFiles = [
    ...mentionedFiles,
    ...(patternMatch ? [patternMatch[1]] : []),
    ...(checkMatch ? [checkMatch[1]] : []),
  ];

  // Return unique files
  return [...new Set(allFiles)];
}

/**
 * Convert GrepResult to RankedSnippet
 *
 * Maps grep search results to ContextBundle format with provenance.
 *
 * @param result - GrepResult from grepInRepo
 * @param baseScore - Base relevance score (default 0.8 for grep matches)
 * @returns RankedSnippet with full provenance
 */
export function convertGrepResultToRankedSnippet(
  result: GrepResult,
  baseScore: number = 0.8
): RankedSnippet {
  return {
    id: randomUUID(),
    content: result.content,
    score: baseScore,
    trust: 1.0,
    rank: 0, // Will be set by rankSnippets()
    provenance: {
      id: randomUUID(),
      source: {
        type: 'repo_file' as const,
        file: result.file,
        line_range: [result.line, result.line],
      },
      retriever: 'grep' as const,
      retrieved_at: new Date().toISOString(),
      content_hash: createHash('md5').update(result.content).digest('hex'),
    },
  };
}

/**
 * Convert file content to RankedSnippet
 *
 * Maps full file content to ContextBundle format with provenance.
 *
 * @param filePath - Path to the file
 * @param content - Full file content
 * @param baseScore - Base relevance score (default 0.9 for explicit file reads)
 * @returns RankedSnippet with full provenance
 */
export function convertFileContentToRankedSnippet(
  filePath: string,
  content: string,
  baseScore: number = 0.9
): RankedSnippet {
  return {
    id: randomUUID(),
    content,
    score: baseScore,
    trust: 1.0,
    rank: 0, // Will be set by rankSnippets()
    provenance: {
      id: randomUUID(),
      source: {
        type: 'repo_file' as const,
        file: filePath,
        line_range: undefined,
      },
      retriever: 'symbol' as const, // Full file read for symbol context
      retrieved_at: new Date().toISOString(),
      content_hash: createHash('md5').update(content).digest('hex'),
    },
  };
}
