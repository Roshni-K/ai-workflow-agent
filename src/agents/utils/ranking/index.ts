/**
 * Ranking Service
 *
 * Pure functions for scoring and ranking results.
 * This is NOT a class - just stateless functions.
 */

import type { Result, RankedResult, Weights } from './types';
import { DEFAULT_WEIGHTS } from './types';

/**
 * Rank results by score
 *
 * Pure function that scores and sorts results based on weighted factors.
 */
export function rankByScore(results: Result[], weights: Weights = DEFAULT_WEIGHTS): RankedResult[] {
  // Calculate final score for each result
  const scored = results.map((result) => {
    const finalScore = calculateScore(result, weights);
    return {
      ...result,
      finalScore,
      rank: 0, // Will be set after sorting
    };
  });

  // Sort by score (descending)
  const sorted = scored.sort((a, b) => b.finalScore - a.finalScore);

  // Assign ranks
  return sorted.map((result, index) => ({
    ...result,
    rank: index + 1,
  }));
}

/**
 * Calculate weighted score for a single result
 */
function calculateScore(result: Result, weights: Weights): number {
  const scores = result.scores || {};

  return (
    (scores.keywordMatch || 0) * weights.keywordMatch +
    (scores.semanticSimilarity || 0) * weights.semanticSimilarity +
    (scores.recency || 0) * weights.recency +
    (scores.popularity || 0) * weights.popularity
  );
}

/**
 * Calculate recency score
 *
 * More recent files get higher scores (0-1 range)
 */
export function calculateRecencyScore(modifiedAt: Date): number {
  const now = new Date();
  const ageMs = now.getTime() - modifiedAt.getTime();
  const ageDays = ageMs / (1000 * 60 * 60 * 24);

  // Exponential decay: recent files get high scores
  // 1.0 for today, 0.5 for 30 days ago, 0.1 for 90 days ago
  return Math.exp(-ageDays / 30);
}

/**
 * Calculate keyword match score
 *
 * Based on term frequency (0-1 range)
 */
export function calculateKeywordScore(content: string, keywords: string[]): number {
  if (keywords.length === 0) return 0;

  const lowerContent = content.toLowerCase();
  const matchCount = keywords.filter((keyword) =>
    lowerContent.includes(keyword.toLowerCase())
  ).length;

  return matchCount / keywords.length;
}
