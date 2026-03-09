/**
 * Intent Analysis Service Types
 *
 * All types specific to intent analysis functionality
 */

import type { IntentSpec } from '../../types/contracts';
import { z } from 'zod';

export type BreadthType = 'narrow' | 'broad';

export type IntentType =
  | 'INFO'
  | 'CODE_CHANGE'
  | 'EXPLAIN'
  | 'DEBUG'
  | 'REFACTOR'
  | 'TEST'
  | 'DOCUMENTATION'
  | 'REVIEW';

export interface IntentAnalyzerState {
  query: string;
  intent_spec?: IntentSpec;
  threadId?: string;
  selectedRepo?: string | null;
}

export const IntentAnalysisSchema = z.object({
  type: z
    .enum([
      'INFO',
      'CODE_CHANGE',
      'EXPLAIN',
      'DEBUG',
      'REFACTOR',
      'TEST',
      'DOCUMENTATION',
      'REVIEW',
    ])
    .describe('The primary intent type based on what the user wants to accomplish'),
  scope: z.object({
    areas: z.array(z.string()).describe('Specific components, files, systems mentioned'),
    breadth: z
      .enum(['narrow', 'broad'])
      .describe('narrow for focused changes, broad for system-wide'),
  }),
  confidence: z.number().min(0).max(1).describe('Overall confidence in the analysis'),
  reasoning: z.string().describe('Brief explanation of the analysis'),
  needs_clarification: z.boolean().describe('Whether user clarification is needed'),
  clarification_questions: z
    .array(z.string())
    .optional()
    .describe('Questions to ask if clarification needed'),
});

export type IntentAnalysisResult = z.infer<typeof IntentAnalysisSchema>;

export type AnalysisResponse =
  | { status: 'complete'; result: IntentAnalysisResult }
  | { status: 'needs_clarification'; questions: string[]; intent_result: IntentAnalysisResult };

export interface QueryValidationResult {
  isValid: boolean;
  reason?: string;
}

export interface SecurityCheckResult {
  isMalicious: boolean;
  reason?: string;
}
