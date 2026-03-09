/**
 * SimilarityProvider: interface + PgVector implementation.
 * Uses native pgvector <=> operator for cosine distance search.
 */

import type { MemoryArtifact, ArtifactFilters } from './types';
import type { MemoryRepository } from './db/repository';

export interface SimilarityResult {
  artifact: MemoryArtifact;
  similarity: number;
}

export interface SimilarityProvider {
  findSimilar(
    queryEmbedding: number[],
    filters: ArtifactFilters,
    limit: number,
  ): Promise<SimilarityResult[]>;
}

export class PgVectorSimilarityProvider implements SimilarityProvider {
  constructor(private repo: MemoryRepository) {}

  async findSimilar(
    queryEmbedding: number[],
    filters: ArtifactFilters,
    limit: number,
  ): Promise<SimilarityResult[]> {
    return this.repo.findSimilar(queryEmbedding, filters, limit);
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0, magA = 0, magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const mag = Math.sqrt(magA) * Math.sqrt(magB);
  return mag === 0 ? 0 : dot / mag;
}

export function createSimilarityProvider(repo: MemoryRepository): SimilarityProvider {
  return new PgVectorSimilarityProvider(repo);
}
