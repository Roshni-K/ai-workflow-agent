/**
 * Retrieval Service Types
 *
 * Now uses LangChain Document format as the primary interface.
 * Legacy types maintained for backward compatibility.
 */

import type { Document } from '@langchain/core/documents';
import type { RankedSnippet, Provenance } from '@/agents/types/contracts';

// Export LangChain Document as the primary retrieval type
export type { Document };

// Legacy types - kept for backward compatibility
export type { RankedSnippet, Provenance };

export type SearchOptions = {
  limit?: number;                // Max number of results (default: 10)
  fileTypes?: string[];          // Filter by file extensions
  excludePaths?: string[];       // Paths to exclude from results
  baseDir?: string;              // Base directory for search (defaults to cwd)
  repository?: string;           // Filter by repository name (for multi-repo support)
};

/**
 * @deprecated Use Document from @langchain/core/documents instead
 * Kept for backward compatibility
 */
export type Snippet = {
  id: string;
  content: string;
  provenance: Provenance;
};
