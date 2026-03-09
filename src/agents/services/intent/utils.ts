/**
 * Utility functions for Intent Analysis Service
 */

import { loadPrompt as loadPromptUtil } from '@/agents/utils/prompt-loader';

// Re-export the common loadPrompt utility
export const loadPrompt = loadPromptUtil;

export const buildUserPrompt = (query: string, clarification?: string): string => {
  if (clarification) {
    return `Analyze this user query with additional clarification:

Original query: "${query}"
User clarification: "${clarification}"

Please analyze the intent considering both the original query and the clarification provided.`;
  }

  return `Analyze this user query: "${query}"`;
};