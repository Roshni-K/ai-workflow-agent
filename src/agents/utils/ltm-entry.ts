/**
 * LTM Entry Factory
 * 
 * Utility functions for creating well-formed LTM entries
 * to keep memory integration code clean and consistent
 */

import type { IntentSpec, ExecutionPlan, Patch, LTMEntry, RankedSnippet, ContextBundle } from '@/agents/types/contracts';
import type { ScoredArtifact } from '@/agents/services/memory/types';

/**
 * Create a success entry for storing successful implementations
 */
export function createSuccessEntry(
  intent: IntentSpec,
  plan: ExecutionPlan,
  prTitle: string,
  prBody: string,
  patch: Patch,
  context?: ContextBundle | null
): LTMEntry {
  const now = new Date().toISOString();
  
  // Extract provenance from context - only use real provenance, no fake fallbacks
  const provenance = context?.provenance || [];
  
  // Build content with plan information
  const planSection = plan.steps?.length 
    ? `## Implementation Steps\n${plan.steps.map((step, i) => {
        const stepDesc = step.description || step.objective;
        const files = [...(step.filesToModify || []), ...(step.filesToAdd || [])];
        const fileInfo = files.length > 0 ? ` (Files: ${files.join(', ')})` : '';
        return `${i + 1}. ${stepDesc}${fileInfo}`;
      }).join('\n')}\n\n`
    : '';

  return {
    id: `success-${Date.now()}`,
    type: 'solution',
    content: `${intent.query}\n\n${planSection}## Solution Implementation\n${prTitle}\n\n${prBody}\n\n## Files Changed\n${patch.files.map(f => `- ${f.action}: ${f.path}`).join('\n')}`,
    embedding: [],
    metadata: {
      intentType: intent.type,
      scope: intent.scope.areas,
      successCount: 1,
      lastUsed: now,
      approvedBy: 'user-confirmed',
      tags: ['successful-implementation', 'pr-created']
    },
    provenance,
    createdAt: now,
    updatedAt: now
  };
}

/**
 * Convert LTM entries to ranked snippets for context building
 */
export function createLTMSnippets(
  entries: LTMEntry[],
  type: 'research' | 'pattern',
  baseScore: number = 0.9
): RankedSnippet[] {
  return entries.map((entry, idx) => {
    const score = baseScore - (idx * 0.02); // Small decrements to maintain ranking
    const trust = type === 'research' ? 0.98 : 0.9;
    
    const contentPrefix = type === 'research' 
      ? `## Previous Successful Research (Success: ${entry.metadata.successCount})`
      : `## Proven Pattern (Used: ${entry.metadata.successCount}x)`;
    
    // Use correct retriever values that match the RankedSnippet type
    const retriever = type === 'research' ? 'ltm_recall' : 'ltm_pattern';
    
    return {
      id: `ltm-${type}-${entry.id}`,
      content: `${contentPrefix}\n${entry.content}`,
      score,
      trust,
      rank: idx,
      provenance: {
        id: entry.id,
        source: { type: 'research' },
        retriever,
        retrieved_at: new Date().toISOString(),
        content_hash: entry.id
      }
    };
  });
}

/**
 * Convert SQLite-backed ScoredArtifacts to RankedSnippets for context building
 */
export function createArtifactSnippets(scored: ScoredArtifact[]): RankedSnippet[] {
  const maxScore = Math.max(...scored.map((s) => s.score), 1);

  return scored.map((s, idx) => {
    const a = s.artifact;
    const label = a.type === 'guardrail' ? '🛡️ Guardrail' :
      a.type === 'fact' ? '📝 Fact' :
      a.type === 'pattern' ? '🔄 Pattern' :
      a.type === 'episodic' ? '📖 Episode' : '⚙️ Preference';

    return {
      id: `mem-${a.type}-${a.id}`,
      content: `## ${label}: ${a.title}\n${a.content}`,
      score: s.score / maxScore, // normalize to 0..1
      trust: a.validated ? 0.95 : 0.8,
      rank: idx,
      provenance: {
        id: a.id,
        source: { type: 'research' as const },
        retriever: 'ltm_recall' as const,
        retrieved_at: new Date().toISOString(),
        content_hash: a.id,
      },
    };
  });
}

/**
 * Format memory patterns for prompt inclusion
 */
export function formatMemoryPatterns(patterns: LTMEntry[]): string {
  if (patterns.length === 0) {
    return '';
  }
  
  let formatted = '\n\n## Successful Implementation Patterns\n';
  patterns.forEach((pattern, idx) => {
    formatted += `\n### Pattern ${idx + 1} (Used ${pattern.metadata.successCount} times)\n${pattern.content}\n`;
  });
  
  return formatted;
}