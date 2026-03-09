/**
 * Vertex AI Configuration Helpers
 *
 * Simple helpers to access Vertex AI configuration from environment variables
 * Environment variables are validated at app startup, not here
 */

/**
 * Google Auth scopes for Vertex AI
 */
export const VERTEX_AI_SCOPES = ['https://www.googleapis.com/auth/cloud-platform'];

/**
 * Get Vertex AI configuration from environment variables
 */
export function getVertexAIConfig(): {
  projectId: string;
  location: string;
  indexEndpointId: string;
  deployedIndexId: string;
  embeddingModel: string;
} {
  return {
    projectId: process.env.GOOGLE_CLOUD_PROJECT!,
    location: process.env.VERTEX_LOCATION || 'asia-southeast1',
    indexEndpointId: process.env.VECTOR_SEARCH_INDEX_ENDPOINT!,
    deployedIndexId: process.env.VECTOR_SEARCH_INDEX_ID!,
    embeddingModel: process.env.VERTEX_EMBEDDING_MODEL || 'text-embedding-005',
  };
}

/**
 * Get Vertex AI endpoint URLs from environment variables
 */
export function getVertexAIEndpoints(): {
  upsertDatapoints: string;
  removeDatapoints: string;
  findNeighbors: string;
  predict: string;
} {
  return {
    upsertDatapoints: process.env.VERTEX_UPSERT_ENDPOINT!,
    removeDatapoints: process.env.VERTEX_REMOVE_ENDPOINT!,
    findNeighbors: process.env.VERTEX_FIND_NEIGHBORS_ENDPOINT!,
    predict: process.env.VERTEX_PREDICT_ENDPOINT!,
  };
}
