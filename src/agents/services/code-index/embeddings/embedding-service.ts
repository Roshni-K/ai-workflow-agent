/**
 * Vertex AI Embedding Service Adapter
 *
 * Generates embeddings using Vertex AI text-embedding-005 model
 * Now powered by LangChain for unified embedding interface
 */

import { createVertexAIEmbeddings } from '@/agents/utils/vertex-embeddings';
import type { VertexAIEmbeddings } from '@langchain/google-vertexai';
import { getVertexAIConfig } from '../config/vertex-ai-config';

export class VertexEmbeddingService {
  private embeddings: VertexAIEmbeddings;

  constructor() {
    // Get configuration from environment
    const config = getVertexAIConfig();

    // Initialize LangChain embeddings
    this.embeddings = createVertexAIEmbeddings({
      model: config.embeddingModel,
    });
  }

  /**
   * Generate embedding for a single text
   */
  async embed(text: string): Promise<number[]> {
    try {
      // Use LangChain's embedQuery method for single text
      const embedding = await this.embeddings.embedQuery(text);

      if (embedding.length === 0) {
        throw new Error('Received empty embedding from API');
      }

      return embedding;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('Embedding generation error:', errorMessage);
      throw error;
    }
  }

  /**
   * Generate embeddings for multiple texts in batch
   *
   * Note: LangChain's embedDocuments handles batching automatically
   */
  async embedBatch(texts: string[]): Promise<number[][]> {
    try {
      // Use LangChain's embedDocuments method for batch processing
      const embeddings = await this.embeddings.embedDocuments(texts);

      if (embeddings.length === 0) {
        throw new Error('Received empty embeddings from API');
      }

      return embeddings;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('Batch embedding generation error:', errorMessage);
      throw error;
    }
  }
}
