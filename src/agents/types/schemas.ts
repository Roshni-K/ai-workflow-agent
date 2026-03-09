/**
 * Zod Schemas for Structured Outputs
 *
 * This file contains Zod schemas used for structured output validation
 * in various nodes of the coding graph.
 */

import { z } from 'zod';

// ============ Research Node Schemas ============

/**
 * Schema for research output - forces the model to produce structured content
 */
export const ResearchOutputSchema = z.object({
  report: z.string().min(100).describe('Complete research report in markdown format. Must start with "# Research Report" and include all required sections: Target Files, Required Imports, Examples, Domain Vocabulary, and Implementation Guidance.'),
});

/**
 * Inferred TypeScript type for ResearchOutputSchema output
 */
export type ResearchOutput = z.infer<typeof ResearchOutputSchema>;

// ============ Plan Node Schemas ============

/**
 * Schema for individual plan steps with structured output validation
 */
export const PlanStepSchema = z.object({
  description: z.string().describe('One-sentence summary of the atomic change'),
  objective: z.string().describe('What this achieves (user-facing result)'),
  query: z.string().describe('Keywords for retrieving relevant code'),
  filesToModify: z.array(z.string()).describe('Exact file paths of EXISTING files to modify'),
  filesToAdd: z.array(z.string()).describe('Exact file paths of NEW files to create'),
  filesToDelete: z.array(z.string()).describe('Exact file paths of files to delete'),
  successCriteria: z.array(z.string()).describe('Specific, testable conditions'),
  implementationDetails: z.string().optional().describe('Step-by-step instructions'),
  constraints: z.record(z.any()).optional().describe('Additional constraints'),
});

/**
 * Schema for the complete execution plan
 */
export const ExecutionPlanSchema = z.object({
  steps: z.array(PlanStepSchema).describe('Array of implementation steps'),
  memoriesApplied: z.array(z.string()).optional().describe('List of memory items (guardrails, facts, patterns, episodes, preferences) that are relevant to this task and were applied in this plan. Copy the exact text for each one applied. Empty array if none were provided or none are relevant to the current task.'),
});

/**
 * Inferred TypeScript type for ExecutionPlanSchema output
 */
export type PlanOutput = z.infer<typeof ExecutionPlanSchema>;

// ============ Code Generation Schemas ============

/**
 * Schema for code generation output with file-level granularity
 */
export const CodeGenerationSchema = z.object({
  files: z.array(
    z.object({
      path: z.string().min(1).describe('Exact file path'),
      content: z.string().min(1).describe('Complete file content - must be non-empty with actual code'),
    })
  ).min(1).describe('Array of modified/created files with complete content - must contain at least one file'),
  summary: z.string().optional().describe('Brief summary of changes made'),
});

/**
 * Inferred TypeScript type for CodeGenerationSchema output
 */
export type CodeGenerationOutput = z.infer<typeof CodeGenerationSchema>;

// ============ Validation Node Schemas ============

/**
 * Schema for validation LLM analysis output
 * Used by metric plugins for structured validation scoring
 */
export const ValidationAnalysisSchema = z.object({
  score: z.number().min(0).max(1).describe('Validation score from 0 to 1'),
  issues: z.array(z.string()).describe('List of specific issues found, one per line'),
  recommendations: z.array(z.string()).describe('List of actionable recommendations, one per line'),
  analysis: z.string().optional().describe('Detailed narrative explaining the evaluation rationale'),
});

/**
 * Inferred TypeScript type for ValidationAnalysisSchema output
 */
export type ValidationAnalysisOutput = z.infer<typeof ValidationAnalysisSchema>;

// ============ Ship Node Schemas ============

/**
 * Schema for PR title generation output
 */
export const PRTitleSchema = z.object({
  title: z
    .string()
    .min(1)
    .max(72)
    .describe('Concise PR title in one line, maximum 72 characters'),
});

/**
 * Inferred TypeScript type for PRTitleSchema output
 */
export type PRTitleOutput = z.infer<typeof PRTitleSchema>;

// ============ LTM Schemas ============

/**
 * Schema for pattern extraction from multiple solutions
 */
export const PatternExtractionSchema = z.object({
  pattern: z
    .string()
    .min(50)
    .describe('Extracted pattern description from multiple solutions, explaining common approach and implementation steps'),
});

/**
 * Inferred TypeScript type for PatternExtractionSchema output
 */
export type PatternExtractionOutput = z.infer<typeof PatternExtractionSchema>;

/**
 * Schema for content summarization output
 */
export const SummarizationSchema = z.object({
  summary: z
    .string()
    .min(50)
    .describe('Summarized content preserving key information, patterns, and important details'),
});

/**
 * Inferred TypeScript type for SummarizationSchema output
 */
export type SummarizationOutput = z.infer<typeof SummarizationSchema>;

// ============ Context Tool Schemas ============

/**
 * Schema for context summarization output
 */
export const ContextSummarySchema = z.object({
  summary: z
    .string()
    .min(1)
    .describe('Compressed context summary preserving relevant information, function/class names, key patterns, and architectural insights'),
});

/**
 * Inferred TypeScript type for ContextSummarySchema output
 */
export type ContextSummaryOutput = z.infer<typeof ContextSummarySchema>;

// ============ Security Schemas ============

/**
 * Schema for security classification output
 */
export const SecurityClassificationSchema = z.object({
  classification: z
    .enum(['SAFE', 'UNSAFE'])
    .describe('Security classification result - SAFE for legitimate queries, UNSAFE for potentially malicious intent'),
  reason: z
    .string()
    .describe('Reason for the classification, explaining why the query is safe or unsafe'),
});

/**
 * Inferred TypeScript type for SecurityClassificationSchema output
 */
export type SecurityClassificationOutput = z.infer<typeof SecurityClassificationSchema>;
