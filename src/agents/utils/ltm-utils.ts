import { loadPrompt } from '@/agents/utils/prompt-loader';
import { createLLMAgent } from '@/agents/services/llm';
import { LTM_CONFIG } from '@/agents/config';
import type { LTMEntry } from '@/agents/types/contracts';
import { HumanMessage } from '@langchain/core/messages';
import { PatternExtractionSchema, type PatternExtractionOutput } from '@/agents/types/schemas';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';

/**
 * Find common scope areas across multiple solutions
 */
export const findCommonScope = (solutions: LTMEntry[]): string[] => {
  if (solutions.length === 0) return [];

  const scopeSets = solutions.map(s => new Set(s.metadata.scope));
  const firstScopeSet = scopeSets[0];
  const commonScope: string[] = Array.from(firstScopeSet).filter((scope: string) =>
    scopeSets.every(set => set.has(scope))
  );

  return commonScope;
};

/**
 * Extract pattern using LLM from multiple solutions
 */
export const extractPatternWithLLM = async (
  solutions: LTMEntry[],
  config?: LangGraphRunnableConfig
): Promise<string> => {
  try {
    const combinedContent = solutions.map((s, i) => 
      `Solution ${i + 1}: ${s.content}`
    ).join('\n\n');
    
    const promptTemplate = await loadPrompt('ltm-extract-pattern.system');
    
    const tracedAgent = createLLMAgent({
      model: LTM_CONFIG.MODEL,
      temperature: 0,
      systemPrompt: promptTemplate,
      structuredOutput: PatternExtractionSchema,
      nodeName: 'ltm-pattern-extraction',
    });

    const result = await tracedAgent.invoke({
      messages: [new HumanMessage(combinedContent)]
    }, config) as PatternExtractionOutput; 

    return result.pattern.trim();
  } catch (error) {
    console.warn('[LTM] Pattern extraction with LLM failed:', error);
    return `Pattern extracted from ${solutions.length} successful solutions in scope: ${findCommonScope(solutions).join(', ')}. Common approach involves similar implementation steps.`;
  }
};