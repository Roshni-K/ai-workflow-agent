/**
 * Context Summarization Tool
 *
 * Compresses context snippets when approaching token limits
 */

import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { HumanMessage } from '@langchain/core/messages';
import { randomUUID } from 'crypto';
import { estimateTokens } from '@/agents/utils/token-counter';
import { createLLMAgent } from '@/agents/services/llm/index';
import { MODELS } from '@/agents/config';
import { ContextSummarySchema, type ContextSummaryOutput } from '@/agents/types/schemas';

export const summarizeContextTool = tool(
  async ({ snippets, targetTokens, query, existingSummary }) => {
    try {
      const sortedSnippets = [...snippets].sort((a, b) => b.relevance - a.relevance);

      const contextContent = sortedSnippets
        .map(
          (snippet, index) =>
            `## Snippet ${index + 1} (${snippet.relevance.toFixed(2)}, ${snippet.source})\n${snippet.content}`
        )
        .join('\n\n---\n\n');

      const systemPrompt = `You are a code context summarization expert.

TASK: Compress code context to ${targetTokens} tokens while preserving information relevant to: "${query}"

REQUIREMENTS:
- Preserve function/class names, key patterns, architectural insights
- Keep error context and debugging information
- Use bullet points and concise technical language
- Group by functionality/files logically
- Include source references: (file.ts:123)

${existingSummary ? `EXISTING SUMMARY:\n${existingSummary}\n\nExtend with new context:` : 'Create summary:'}`;

      const tracedAgent = createLLMAgent({
        model: process.env.LLM_MODEL || MODELS.PRIMARY,
        temperature: 0.1,
        systemPrompt: systemPrompt,
        structuredOutput: ContextSummarySchema,
        nodeName: 'context-summarization',
      });

      const result = await tracedAgent.invoke({
        messages: [new HumanMessage(contextContent)],
      }) as ContextSummaryOutput; 

      const summaryContent = result.summary;

      const summarySnippet = {
        id: `summary_${randomUUID()}`,
        content: summaryContent,
        relevance: Math.max(...snippets.map((s) => s.relevance)),
        source: 'context_summary',
        tokens: estimateTokens(summaryContent),
        isSummary: true,
        compressedFrom: snippets.map((s) => s.source),
      };

      return {
        success: true,
        summarySnippet,
        originalTokens: snippets.reduce((sum, s) => sum + (s.tokens || 0), 0),
        compressedTokens: summarySnippet.tokens,
        compressionRatio:
          snippets.reduce((sum, s) => sum + (s.tokens || 0), 0) / summarySnippet.tokens,
      };
    } catch (error: unknown) {
      return {
        success: false,
        error: `Summarization failed: ${error instanceof Error ? error.message : String(error)}`,
        summarySnippet: null,
      };
    }
  },
  {
    name: 'summarize_context',
    description:
      'Compress context snippets into summary when approaching token limits. Preserves key information while reducing token count.',
    schema: z.object({
      snippets: z.array(
        z.object({
          id: z.string(),
          content: z.string(),
          relevance: z.number(),
          source: z.string(),
          tokens: z.number().optional(),
        })
      ),
      targetTokens: z.number(),
      query: z.string(),
      existingSummary: z.string().optional(),
    }),
  }
);
