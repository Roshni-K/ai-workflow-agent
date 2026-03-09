/**
 * Distill Episode: LLM extracts structured episode from coding session context.
 */

import { HumanMessage } from '@langchain/core/messages';
import { createLLMAgent } from '@/agents/services/llm';
import { LTM_CONFIG } from '@/agents/config';
import { EpisodeDraftSchema, type EpisodeDraft } from '../types';

const DISTILL_MODEL = LTM_CONFIG.DISTILL_MODEL;

const SYSTEM_PROMPT = `You are a memory distillation agent. Given a coding session summary, extract a structured episode.

Respond with:
- sessionType: one of "bug_fix", "feature", "refactor", "config", "docs", "other"
- summary: one-sentence summary of what happened (max 100 chars)
- context: the starting situation / what was the problem
- actions: list of key steps taken (3-5 items)
- outcome: what was the end result
- filesInvolved: list of files mentioned or changed
- learnings: declarative facts discovered (e.g. "Auth tokens expire after 24 hours"). NOT action instructions.
- tags: relevant topic tags (lowercase)
- confidence: 0.0-1.0 how confident you are this is a meaningful episode worth remembering

Focus on extracting reusable knowledge, not play-by-play narration.`;

export async function distillEpisode(sessionSummary: string): Promise<{
  draft: EpisodeDraft;
  shouldStore: boolean;
  shouldExtractGuardrail: boolean;
  shouldExtractFacts: boolean;
}> {
  const model = createLLMAgent({
    model: DISTILL_MODEL,
    temperature: 0.1,
    systemPrompt: SYSTEM_PROMPT,
    structuredOutput: EpisodeDraftSchema,
  });

  const result = await model.invoke({ messages: [new HumanMessage(sessionSummary)] });
  const draft = (result as { data: EpisodeDraft }).data;

  const shouldStore = draft.confidence >= 0.7 || draft.learnings.length > 0;
  const shouldExtractGuardrail = draft.sessionType === 'bug_fix';
  const shouldExtractFacts = draft.learnings.length > 0;

  console.log('[Distill] Episode:', { type: draft.sessionType, confidence: draft.confidence, shouldStore, learnings: draft.learnings.length });

  return { draft, shouldStore, shouldExtractGuardrail, shouldExtractFacts };
}
