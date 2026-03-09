/**
 * Retrieval Service
 *
 * Code search using semantic vector search (Vertex AI Vector Search).
 *
 * Uses only vector search - no grep or directory scanning needed because:
 * - Embeddings capture semantic meaning (not just keywords)
 * - Code is indexed with rich metadata (functions, classes, comments, keywords)
 * - Vector search finds conceptually similar code, not just exact matches
 *
 * Now powered by LangChain for:
 * - Simplified embedding generation (VertexAIEmbeddings)
 * - Standard Document interface (compatible with LangGraph)
 * - Retriever pattern for agentic workflows
 *
 * Contract: See README.md
 */

import { createVertexAIEmbeddings } from '@/agents/utils/vertex-embeddings';
import type { VertexAIEmbeddings } from '@langchain/google-vertexai';
import { GoogleAuth } from 'google-auth-library';
import { Document } from '@langchain/core/documents';
import type { SearchOptions } from './types';
import {
  getVertexAIConfig,
  getVertexAIEndpoints,
  VERTEX_AI_SCOPES,
} from '../code-index/config/vertex-ai-config';

interface EmbeddingMetadata {
  content?: string;
  file_path?: string;
  source?: string;
  start_line?: number;
  end_line?: number;
  chunk_type?: string;
  function_name?: string;
  class_name?: string;
  content_hash?: string;
  // Repository metadata (stored during indexing)
  repository?: string;
  directory?: string;
  file_type?: string;
  chunkingMethod?: string;
}

export class RetrievalSystem {
  private embeddings: VertexAIEmbeddings;
  private auth: GoogleAuth;
  private config: ReturnType<typeof getVertexAIConfig>;
  private endpoints: ReturnType<typeof getVertexAIEndpoints>;

  constructor() {
    // Get configuration from environment
    this.config = getVertexAIConfig();
    this.endpoints = getVertexAIEndpoints();

    // Initialize LangChain embeddings
    this.embeddings = createVertexAIEmbeddings({
      model: this.config.embeddingModel,
    });

    // Initialize Google Auth for vector search API
    this.auth = new GoogleAuth({
      scopes: VERTEX_AI_SCOPES,
    });
  }

  /**
   * Search for code using semantic vector search
   *
   * Uses Vertex AI Vector Search to find semantically similar code snippets
   * Returns LangChain Document format for compatibility with LangGraph workflows
   *
   * @param query - Natural language search query
   * @param options - Search options (limit, filters)
   * @returns Array of LangChain Documents with code content and metadata
   */
  async semanticSearch(query: string, options: SearchOptions = {}): Promise<Document[]> {
    const limit = options.limit || 10;
    const documents: Document[] = [];

    try {
      // Generate embedding using LangChain (replaces manual REST API call)
      const queryEmbedding = await this.embeddings.embedQuery(query);

      // Get access token for vector search API
      const accessToken = await this.auth.getAccessToken();

      // Use public endpoint for search
      const endpoint = this.endpoints.findNeighbors;

      // Adaptive fetching strategy:
      // - If repository filter specified: Start with more results for client-side filtering
      // - If restricts don't work, we need to over-fetch and filter client-side
      let fetchSize = options.repository ? limit * 3 : limit;
      let totalFetched = 0;
      const maxRetries = 3;
      let retryCount = 0;

      while (documents.length < limit && retryCount < maxRetries) {
        // Build query with repository filter inside datapoint
        const datapoint: {
          featureVector: number[];
          restricts?: Array<{ namespace: string; allowList: string[] }>;
        } = {
          featureVector: queryEmbedding,
        };

        if (options.repository) {
          datapoint.restricts = [
            {
              namespace: 'repository',
              allowList: [options.repository],
            },
          ];
        }

        const searchQuery = {
          datapoint,
          neighborCount: fetchSize + totalFetched, // Fetch more on each retry
        };

        const searchRequest = {
          deployedIndexId: this.config.deployedIndexId,
          queries: [searchQuery],
          returnFullDatapoint: true, // Get embedding_metadata back
        };

        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(searchRequest),
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`Vector search API error: ${response.statusText} - ${errorText}`);
        }

        const result = await response.json() as {
          nearestNeighbors?: Array<{
            neighbors?: Array<{
              datapoint?: {
                datapointId?: string;
                datapoint_id?: string;
                embeddingMetadata?: EmbeddingMetadata;
                embedding_metadata?: EmbeddingMetadata;
              };
              distance?: number;
            }>;
          }>;
        };
        const neighbors = result.nearestNeighbors?.[0]?.neighbors || [];
        totalFetched = neighbors.length;

        // Process all neighbors with client-side filtering
        const batchDocuments: Document[] = [];
        for (const neighbor of neighbors) {
          const embeddingMetadata = neighbor.datapoint?.embeddingMetadata || neighbor.datapoint?.embedding_metadata;

          if (embeddingMetadata) {
            const datapointId = neighbor.datapoint?.datapointId || neighbor.datapoint?.datapoint_id || '';
            const filePath = embeddingMetadata.file_path || embeddingMetadata.source || 'unknown';
            // Use actual repository from embedding metadata (stored during indexing)
            const actualRepository = embeddingMetadata.repository || 'unknown';

            // CLIENT-SIDE FILTERING: Skip if repository doesn't match filter
            if (options.repository && actualRepository !== options.repository) {
              continue; // Skip this document
            }

            // Create LangChain Document with rich metadata
            const doc = new Document({
              pageContent: embeddingMetadata.content || '',
              metadata: {
                // Core identification
                id: datapointId,
                file_path: filePath,
                repository: actualRepository, // Use actual repository from vector store

                // Code location
                start_line: embeddingMetadata.start_line,
                end_line: embeddingMetadata.end_line,

                // Code structure
                chunk_type: embeddingMetadata.chunk_type,
                function_name: embeddingMetadata.function_name,
                class_name: embeddingMetadata.class_name,

                // File metadata
                directory: embeddingMetadata.directory,
                file_type: embeddingMetadata.file_type,

                // Search relevance
                distance: neighbor.distance,

                // Provenance (for backward compatibility)
                provenance: {
                  id: datapointId,
                  source: {
                    type: 'repo_file' as const,
                    file: filePath,
                    line_range: embeddingMetadata.start_line && embeddingMetadata.end_line
                      ? [embeddingMetadata.start_line, embeddingMetadata.end_line] as [number, number]
                      : undefined,
                  },
                  retriever: 'embedding' as const,
                  retrieved_at: new Date().toISOString(),
                  content_hash: embeddingMetadata.content_hash || '',
                },
              },
            });

            batchDocuments.push(doc);

            // Log each file retrieved with its actual repository source from vector store
            console.log(
              `[RetrievalSystem] Retrieved: ${filePath} ` +
              `(repo: ${actualRepository}, ` +
              `lines: ${embeddingMetadata.start_line || '?'}-${embeddingMetadata.end_line || '?'})`
            );

            // Stop if we have enough documents
            if (batchDocuments.length >= limit) {
              break;
            }
          }
        }

        // Add batch to final results
        documents.push(...batchDocuments.slice(0, limit - documents.length));

        // Check if we need to retry
        if (documents.length < limit && totalFetched > 0) {
          retryCount++;
          fetchSize = fetchSize * 2; // Double fetch size for next retry
          console.log(
            `[RetrievalSystem] Client-side filtering resulted in ${documents.length}/${limit} documents. ` +
            `Retrying with fetchSize=${fetchSize + totalFetched} (retry ${retryCount}/${maxRetries})...`
          );
        } else {
          break; // We have enough documents or no more results
        }
      }

      // Count documents by their actual repository
      const repoCount = new Map<string, number>();
      documents.forEach(doc => {
        const repo = doc.metadata.repository || 'unknown';
        repoCount.set(repo, (repoCount.get(repo) || 0) + 1);
      });

      const repoSummary = Array.from(repoCount.entries())
        .map(([repo, count]) => `${repo}: ${count}`)
        .join(', ');

      console.log(
        `[RetrievalSystem] Search complete: ${documents.length} documents ` +
        `(${repoSummary})` +
        (options.repository ? ` [filtered by: ${options.repository}]` : '') +
        (retryCount > 0 ? ` [retries: ${retryCount}]` : '')
      );

      return documents;
    } catch (error) {
      console.error('Vector search error:', error);
      return [];
    }
  }

  /**
   * Main search interface - uses semantic vector search only
   *
   * Vector search is sufficient for code retrieval as it:
   * - Understands semantic meaning (not just keywords)
   * - Already indexed with rich metadata (functions, classes, keywords)
   * - Captures relationships between code chunks
   * - No need for grep or directory scanning
   *
   * @param query - Natural language search query
   * @param options - Search options (limit, filters)
   * @returns Array of semantically similar code snippets as LangChain Documents
   */
  async search(query: string, options: SearchOptions = {}): Promise<Document[]> {
    // Always use semantic search - it's the most effective approach
    return this.semanticSearch(query, options);
  }
}

// Export LangChain Document type for external use
export { Document } from '@langchain/core/documents';
export type { SearchOptions } from './types';
