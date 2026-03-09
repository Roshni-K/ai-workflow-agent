/**
 * Ranking Service Types
 */

export type { RankedSnippet } from '@/agents/types/contracts';

export type Result = {
  id: string;
  content: string;
  metadata?: Record<string, unknown>;
  scores?: {
    keywordMatch?: number;
    semanticSimilarity?: number;
    recency?: number;
    popularity?: number;
  };
};

export type RankedResult = Result & {
  finalScore: number;
  rank: number;
};

export type Weights = {
  keywordMatch: number;
  semanticSimilarity: number;
  recency: number;
  popularity: number;
};

export const DEFAULT_WEIGHTS: Weights = {
  keywordMatch: 0.3,
  semanticSimilarity: 0.4,
  recency: 0.2,
  popularity: 0.1,
};
