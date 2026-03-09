/**
 * Ranking and Selection Utilities
 *
 * Pure functions for ranking snippets and fitting them within token budgets.
 * No side effects - deterministic behavior.
 */

import type { RankedSnippet, IntentSpec } from '@/agents/types/contracts';
import { estimateTokens } from '@/agents/utils/token-counter';
import { summarizeContextTool } from '@/agents/tools/context/summarize';
import { randomUUID, createHash } from 'node:crypto';
import { SYMBOL_MATCH_BOOST, COVERAGE_CALCULATION_DIVISOR } from './constants';

/**
 * Rank snippets by relevance score
 *
 * Combines multiple factors:
 * - Semantic similarity score (from retrieval)
 * - Intent scope match (boost if in target areas)
 * - Trust factor (source reliability)
 *
 * @param snippets - Unranked or partially ranked snippets
 * @param intent - User intent for context-aware scoring
 * @returns Sorted and re-ranked snippets
 */
export function rankSnippets(snippets: RankedSnippet[], intent: IntentSpec): RankedSnippet[] {
  // Calculate final score for each snippet
  const scored = snippets.map((snippet) => {
    let finalScore = snippet.score; // Base score from retrieval

    // Boost if file path matches intent scope areas
    if (intent.scope.areas.length > 0) {
      const matchesScope = intent.scope.areas.some((area) => {
        const filePath = snippet.provenance?.source?.file || '';
        return filePath.includes(area);
      });

      if (matchesScope) {
        finalScore *= SYMBOL_MATCH_BOOST; // 30% boost for scope match
      }
    }

    // Apply trust factor
    finalScore *= snippet.trust;

    // Cap at 1.0
    finalScore = Math.min(finalScore, 1.0);

    return {
      ...snippet,
      score: finalScore,
    };
  });

  // Sort by score descending
  scored.sort((a, b) => b.score - a.score);

  // Add rank field (1-indexed)
  return scored.map((snippet, index) => ({
    ...snippet,
    rank: index + 1,
  }));
}

/**
 * Truncate snippets to fit within token budget
 *
 * Keeps highest-scored snippets until budget is exhausted.
 * Uses rough token estimation (4 chars ≈ 1 token).
 *
 * @param snippets - Ranked snippets (should be pre-sorted by score)
 * @param tokenBudget - Maximum tokens to include
 * @returns Truncated snippet array
 */
export function truncateToFit(snippets: RankedSnippet[], tokenBudget: number): RankedSnippet[] {
  const selected: RankedSnippet[] = [];
  let tokensUsed = 0;

  for (const snippet of snippets) {
    const snippetTokens = estimateTokens(snippet.content);

    if (tokensUsed + snippetTokens <= tokenBudget) {
      selected.push(snippet);
      tokensUsed += snippetTokens;
    } else {
      // Budget exhausted
      break;
    }
  }

  return selected;
}

/**
 * Calculate confidence score from selected snippets
 *
 * Higher confidence indicates better context coverage.
 * Based on:
 * - Average snippet score
 * - Number of snippets (more is better, up to a point)
 * - Score distribution (prefer consistent scores)
 *
 * @param snippets - Selected snippets after ranking and truncation
 * @returns Confidence score (0..1)
 */
export function calculateConfidence(snippets: RankedSnippet[]): number {
  if (snippets.length === 0) {
    return 0;
  }

  // Average score (primary factor)
  const avgScore = snippets.reduce((sum, s) => sum + s.score, 0) / snippets.length;

  // Coverage bonus (more snippets = more coverage, but diminishing returns)
  const coverageBonus = Math.min(snippets.length / COVERAGE_CALCULATION_DIVISOR, 0.2); // Max 20% boost at 10+ snippets

  // Consistency penalty (high variance = less reliable)
  const scores = snippets.map((s) => s.score);
  const variance =
    scores.reduce((sum, score) => sum + Math.pow(score - avgScore, 2), 0) / scores.length;
  const consistencyPenalty = Math.min(variance * 0.3, 0.15); // Max 15% penalty

  // Final confidence
  const confidence = avgScore + coverageBonus - consistencyPenalty;

  // Cap at 1.0
  return Math.min(Math.max(confidence, 0), 1.0);
}

/**
 * Apply budget management with smart summarization
 *
 * Attempts to fit snippets within budget using truncation.
 * If valuable context (high/medium relevance) is dropped, summarizes it.
 *
 * Strategy:
 * 1. Categorize snippets by relevance (high ≥0.7, medium 0.4-0.7, low <0.4)
 * 2. Try greedy truncation
 * 3. If high/medium snippets dropped → summarize them
 * 4. If only low snippets dropped → skip summarization (not worth tokens)
 *
 * @param ranked - Ranked snippets (pre-sorted by score)
 * @param tokenBudget - Maximum tokens to include
 * @param query - Original query for summarization context
 * @returns Selected snippets (including summary if applicable) and token count
 */
export async function applyBudgetWithSummarization(
  ranked: RankedSnippet[],
  tokenBudget: number,
  query: string
): Promise<{ selected: RankedSnippet[]; tokensUsed: number }> {
  // Step 1: Categorize by relevance
  const highRelevance: RankedSnippet[] = []; // score >= 0.7
  const mediumRelevance: RankedSnippet[] = []; // 0.4 <= score < 0.7
  const lowRelevance: RankedSnippet[] = []; // score < 0.4

  for (const snippet of ranked) {
    if (snippet.score >= 0.7) {
      highRelevance.push(snippet);
    } else if (snippet.score >= 0.4) {
      mediumRelevance.push(snippet);
    } else {
      lowRelevance.push(snippet);
    }
  }

  // Step 2: Try truncation (prioritize by relevance tier)
  const selected: RankedSnippet[] = [];
  const candidates = [...highRelevance, ...mediumRelevance, ...lowRelevance];
  let tokensUsed = 0;

  for (const snippet of candidates) {
    const snippetTokens = estimateTokens(snippet.content);

    if (tokensUsed + snippetTokens <= tokenBudget) {
      selected.push(snippet);
      tokensUsed += snippetTokens;
    }
  }

  // Step 3: Determine what was dropped
  const selectedIds = new Set(selected.map((s) => s.id));
  const droppedHigh = highRelevance.filter((s) => !selectedIds.has(s.id));
  const droppedMedium = mediumRelevance.filter((s) => !selectedIds.has(s.id));

  // Step 4: Decide whether to summarize
  // - Always summarize if high-relevance dropped (valuable context)
  // - Summarize medium if dropped AND sufficient space (>1000 tokens)
  // - Skip if only low-relevance dropped (not worth tokens)
  const remainingBudget = tokenBudget - tokensUsed;
  const shouldSummarize =
    droppedHigh.length > 0 || (droppedMedium.length > 0 && remainingBudget > 1000);

  if (!shouldSummarize) {
    if (droppedHigh.length > 0 || droppedMedium.length > 0) {
      console.log(
        `[Budget Management] Valuable snippets dropped but insufficient space for summary (${remainingBudget} tokens)`
      );
    }
    return { selected, tokensUsed };
  }

  // Step 5: Prepare snippets for summarization
  const toSummarize: RankedSnippet[] = [];

  // Always include dropped high-relevance
  toSummarize.push(...droppedHigh);

  // Include medium-relevance if space allows
  if (droppedMedium.length > 0) {
    toSummarize.push(...droppedMedium);
  }

  console.log(
    `[Budget Management] Budget hit: Summarizing ${toSummarize.length} snippets ` +
      `(${droppedHigh.length} high, ${droppedMedium.length} medium relevance)`
  );

  // Step 6: Call summarization tool
  try {
    const summaryResult = await summarizeContextTool.invoke({
      snippets: toSummarize.map((s) => ({
        id: s.id,
        content: s.content,
        relevance: s.score,
        source: s.provenance.source.file || 'unknown',
        tokens: estimateTokens(s.content),
      })),
      targetTokens: Math.floor(remainingBudget * 0.8), // Use 80% of remaining budget
      query,
    });

    if (!summaryResult.success || !summaryResult.summarySnippet) {
      console.warn('[Budget Management] Summarization failed, using truncated set');
      return { selected, tokensUsed };
    }

    // Step 7: Convert summary to RankedSnippet (no contract change)
    const summarySnippet: RankedSnippet = {
      id: summaryResult.summarySnippet.id,
      content: summaryResult.summarySnippet.content,
      score: Math.max(...toSummarize.map((s) => s.score)), // Keep highest score
      trust: 1.0,
      rank: selected.length + 1,
      provenance: {
        id: randomUUID(),
        source: {
          type: 'research' as const,
          file: undefined,
          line_range: undefined,
        },
        retriever: 'llm_summary' as const,
        retrieved_at: new Date().toISOString(),
        content_hash: createHash('md5').update(summaryResult.summarySnippet.content).digest('hex'),
      },
    };

    const summaryTokens = summaryResult.summarySnippet.tokens;

    console.log(
      `[Budget Management] Summarization complete: ${(summaryResult.compressionRatio || 1).toFixed(1)}x compression, ` +
        `${summaryTokens} tokens`
    );

    return {
      selected: [...selected, summarySnippet],
      tokensUsed: tokensUsed + summaryTokens,
    };
  } catch (error) {
    console.error('[Budget Management] Summarization error:', error);
    return { selected, tokensUsed };
  }
}

/**
 * Format snippets as markdown for prompt inclusion
 *
 * @param snippets - Snippets to format
 * @returns Formatted markdown string
 */
export function formatSnippets(snippets: RankedSnippet[]): string {
  if (snippets.length === 0) {
    return 'No code snippets found.';
  }

  return snippets
    .map((snippet, index) => {
      const header = `### Snippet ${index + 1} (score: ${snippet.score.toFixed(2)}, rank: ${snippet.rank})`;
      const source = snippet.provenance?.source?.file
        ? `**Source**: \`${snippet.provenance.source.file}\``
        : '';
      const lineRange = snippet.provenance?.source?.line_range
        ? ` (lines ${snippet.provenance.source.line_range[0]}-${snippet.provenance.source.line_range[1]})`
        : '';

      return `${header}\n${source}${lineRange}\n\n\`\`\`\n${snippet.content}\n\`\`\``;
    })
    .join('\n\n---\n\n');
}
