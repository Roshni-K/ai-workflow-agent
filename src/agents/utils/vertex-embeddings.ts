/**
 * Factory for Vertex AI Embeddings with request labels (cost tracking).
 * Use this instead of new VertexAIEmbeddings(...) so all embedding calls are labeled.
 */

import { VertexAIEmbeddings } from '@langchain/google-vertexai';
import { getVertexLabels } from '@/agents/config';

export function createVertexAIEmbeddings(options: { model: string }): VertexAIEmbeddings {
  const labels = getVertexLabels();
  return new VertexAIEmbeddings({
    ...options,
    ...(labels !== undefined && { labels }),
  });
}
