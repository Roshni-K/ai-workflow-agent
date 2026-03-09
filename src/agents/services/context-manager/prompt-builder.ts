/**
 * Context Engineering Module
 *
 * Responsible for all context processing, snippet extraction, and bundle building.
 * Pure domain logic with no LangGraph dependencies.
 *
 * Features:
 * - Relevance scoring using keyword matching
 * - Snippet extraction and validation
 * - ContextBundle construction and schema transformation
 * - Provenance metadata generation
 *
 * @module context-engineering
 */

import type { IntentSpec, RankedSnippet } from '@/agents/types/contracts';
import { formatPromptSections, formatPrompt } from '@/agents/utils/formatting';
import { loadPrompt } from '@/agents/utils/prompt-loader';

// ============================================================================
// Internal Types
// ============================================================================

/**
 * Parsed plan step structure from JSON
 */
interface ParsedPlanStep {
  description?: string;
  objective?: string;
  query?: string;
  filesToModify?: string[];
  successCriteria?: string[];
  constraints?: Record<string, unknown>;
}

// ============================================================================
// Tool to Retriever Mapping
// ============================================================================

/**
 * Map tool names to retriever types for provenance metadata
 *
 * @param toolName - Name of the tool that retrieved the content
 * @returns Retriever type for provenance tracking
 */
export function mapToolToRetriever(
  toolName: string
): 'symbol' | 'grep' | 'embedding' | 'llm_summary' {
  switch (toolName) {
    case 'read_file':
      return 'symbol';
    case 'grep':
    case 'grep_tool':
      return 'grep';
    case 'symbol_search':
      return 'symbol';
    case 'context_summary':
      return 'llm_summary';
    default:
      return 'grep';
  }
}

// ============================================================================
// Stage-Specific Prompt Formatting
// ============================================================================

/**
 * Format research stage prompt
 */
export async function buildResearchPrompt(
  intent: IntentSpec,
  rankedSnippets: RankedSnippet[],
  iteration: number,
  confidence: number,
  fileReferences: string[],
  domainSpecificVocabulary?: string,
  pastResearch?: string[],
  memories?: string[]
): Promise<string> {
  // Load system prompt
  const researchSystemPrompt = await loadPrompt('research.user');

  // Build memories section — same format as plan phase
  let memoriesSection = '';
  if (memories && memories.length > 0) {
    const memoriesList = memories.map((g) => `- ${g}`).join('\n');
    memoriesSection = `## Memories from Previous Sessions

The following items were learned from previous sessions. Each is tagged with its type — treat them accordingly:

- **[guardrail]**: Hard rules that MUST be followed if relevant. Violating a relevant guardrail is a planning error.
- **[fact]**: Verified facts about the codebase or project. Use as ground truth when relevant.
- **[pattern]**: Recommended implementation patterns. Follow when applicable, but can be adapted if the task requires it.
- **[episodic]**: Context from past sessions. Use as background reference, not as a directive.
- **[preference]**: User preferences. Respect when relevant, but lower priority than guardrails and facts.

${memoriesList}`;
  }

  // Format system prompt with variables
  const systemPrompt = formatPrompt(researchSystemPrompt, {
    query: intent.query,
    intentType: intent.type,
    intentAreas: intent.scope?.areas?.join(', ') || undefined,
    intentBreadth: intent.scope?.breadth,
    scopeAreas: intent.scope?.areas?.join(', ') || 'general',
    breadth: intent.scope?.breadth || 'narrow',
    metadataSummary: formatMetadataSummary(rankedSnippets, fileReferences, confidence, iteration),
    memoriesSection,
  });

  // Build sections
  const sections: Record<string, string> = {
    SYSTEM: systemPrompt,
    CONTEXT: formatCodeSnippets(rankedSnippets),
  };

  // Add domain-specific rules if available
  if (domainSpecificVocabulary) {
    sections.DOMAIN_VOCABULARY = domainSpecificVocabulary;
  }

  // Add past research if available (from LTM v0.2+)
  if (pastResearch && pastResearch.length > 0) {
    sections.PAST_RESEARCH = pastResearch.join('\n\n---\n\n');
  }

  return formatPromptSections(sections);
}

/**
 * Format Q&A stage prompt
 *
 * Used by: Q&A subgraph nodes
 * Builds context for answering code questions with citations
 *
 * Template variables: query (user question), tokenBudget (response length limit), metadataSummary (context stats)
 */
export async function buildQAPrompt(
  intent: IntentSpec,
  rankedSnippets: RankedSnippet[],
  iteration: number,
  confidence: number,
  fileReferences: string[],
  domainSpecificVocabulary?: string,
  memories?: string[]
): Promise<string> {
  // Load system prompt
  const qaSystemPrompt = await loadPrompt('qa.user');

  // Build memories section
  let memoriesSection = '';
  if (memories && memories.length > 0) {
    const memoriesList = memories.map((g) => `- ${g}`).join('\n');
    memoriesSection = `## Memories from Previous Sessions

The following items were learned from previous sessions. Each is tagged with its type — treat them accordingly:

- **[guardrail]**: Hard rules that MUST be followed if relevant.
- **[fact]**: Verified facts about the codebase or project. Use as ground truth when relevant.
- **[pattern]**: Recommended implementation patterns. Follow when applicable.
- **[episodic]**: Context from past sessions. Use as background reference.
- **[preference]**: User preferences. Respect when relevant.

${memoriesList}`;
  }

  // Format system prompt with variables
  const systemPrompt = formatPrompt(qaSystemPrompt, {
    query: intent.query,
    tokenBudget: intent.budgets.tokens.toString(),
    metadataSummary: formatMetadataSummary(rankedSnippets, fileReferences, confidence, iteration),
    memoriesSection,
  });

  // Build sections
  const sections: Record<string, string> = {
    SYSTEM: systemPrompt,
    CONTEXT: formatCodeSnippets(rankedSnippets),
  };

  // Add domain-specific vocabulary if available
  if (domainSpecificVocabulary) {
    sections.DOMAIN_VOCABULARY = domainSpecificVocabulary;
  }

  return formatPromptSections(sections);
}

/**
 * Format planning stage prompt
 *
 * Template variables: query, intentType, scopeAreas, breadth, tokenBudget, latencyBudget, metadataSummary, researchContext, previousPlanSection, planFeedbackSection
 */
export async function buildPlanPrompt(
  intent: IntentSpec,
  rankedSnippets: RankedSnippet[],
  researchContent: string | null,
  iteration: number,
  confidence: number,
  fileReferences: string[],
  previousPlan?: unknown,
  planFeedback?: string,
  successfulPatterns?: string[],
  memories?: string[]
): Promise<string> {
  // Load system prompt
  const planningSystemPrompt = await loadPrompt('plan.user');

  // Build previous plan section content if retrying
  let previousPlanSection = '';
  if (previousPlan && planFeedback) {
    const previousPlanTemplate = await loadPrompt('plan.partial.previous-plan');
    previousPlanSection = formatPrompt(previousPlanTemplate, {
      previousPlan: JSON.stringify(previousPlan, null, 2),
    });
  }

  // Build plan feedback section content if retrying
  let planFeedbackSection = '';
  if (planFeedback && previousPlan) {
    const planFeedbackTemplate = await loadPrompt('plan.partial.feedback');
    planFeedbackSection = formatPrompt(planFeedbackTemplate, {
      planFeedback,
    });
  }

  // Build memories section — only relevant items should be applied
  let memoriesSection = '';
  if (memories && memories.length > 0) {
    const memoriesList = memories.map((g) => `- ${g}`).join('\n');
    memoriesSection = `## Memories from Previous Sessions

The following items were learned from previous sessions. Each is tagged with its type — treat them accordingly:

- **[guardrail]**: Hard rules that MUST be followed if relevant. Violating a relevant guardrail is a planning error.
- **[fact]**: Verified facts about the codebase or project. Use as ground truth when relevant.
- **[pattern]**: Recommended implementation patterns. Follow when applicable, but can be adapted if the task requires it.
- **[episodic]**: Context from past sessions. Use as background reference, not as a directive.
- **[preference]**: User preferences. Respect when relevant, but lower priority than guardrails and facts.

${memoriesList}

**Instructions**:
1. Review each item and determine if it is relevant to this task
2. For relevant items, ensure your plan respects them (with priority: guardrail > fact > pattern > episodic > preference)
3. In the \`memoriesApplied\` output field, copy the exact text of each item you applied. Leave empty if none are relevant.`;
  }

  // Format system prompt with variables
  const systemPrompt = formatPrompt(planningSystemPrompt, {
    query: intent.query,
    researchContext: researchContent || '',
    intentType: intent.type,
    scopeAreas: intent.scope?.areas?.join(', ') || 'general',
    breadth: intent.scope?.breadth || 'narrow',
    tokenBudget: intent.budgets.tokens.toString(),
    latencyBudget: intent.budgets.latency_ms.toString(),
    metadataSummary: formatMetadataSummary(rankedSnippets, fileReferences, confidence, iteration),
    previousPlanSection,
    planFeedbackSection,
    memoriesSection,
  });

  // Build sections
  // NOTE: researchContent is already embedded in systemPrompt via {{researchContext}} in plan.md.
  // Do NOT add a separate RESEARCH section here — that would duplicate it.
  const sections: Record<string, string> = {
    SYSTEM: systemPrompt,
    CONTEXT: formatCodeSnippets(rankedSnippets),
  };

  // Add successful patterns from LTM if available (v0.2+)
  if (successfulPatterns && successfulPatterns.length > 0) {
    sections.SUCCESSFUL_PATTERNS = successfulPatterns.join('\n\n---\n\n');
  }

  return formatPromptSections(sections);
}

/**
 * Format implementation stage prompt
 *
 * Used for regular implementation (first attempt or retries without errors).
 * When errorHistory has entries, buildErrorRecoveryPrompt() is used instead.
 *
 * @param errorHistory - Intentionally unused; error cases route to buildErrorRecoveryPrompt()
 */
export async function buildImplementPrompt(
  intent: IntentSpec,
  rankedSnippets: RankedSnippet[],
  researchContent: string | null,
  planContent: string | null,
  iteration: number,
  confidence: number,
  fileReferences: string[]
): Promise<string> {
  // Load system prompt
  const codingSystemPrompt = await loadPrompt('generate-code.context');

  // Parse current step from plan if available
  let currentStep = 'N/A';
  let parsedPlan: ParsedPlanStep | null = null;

  if (planContent) {
    try {
      parsedPlan = JSON.parse(planContent) as ParsedPlanStep;
      currentStep = parsedPlan.description || 'N/A';
    } catch {
      // Ignore parsing errors
    }
  }

  // Format system prompt with variables
  const systemPrompt = formatPrompt(codingSystemPrompt, {
    query: intent.query,
    currentStep,
    planContext: planContent || '',
    researchContext: researchContent || '',
    errorContext: undefined, // No errors in regular implementation
    iteration: iteration.toString(),
    metadataSummary: formatMetadataSummary(rankedSnippets, fileReferences, confidence, iteration),
  });

  // Build sections
  // NOTE: researchContent is already embedded in systemPrompt via {{researchContext}} in implement.md.
  // Do NOT add a separate RESEARCH section here — that would duplicate it.
  const sections: Record<string, string> = {
    SYSTEM: systemPrompt,
    CONTEXT: formatCodeSnippets(rankedSnippets),
  };

  // Add current step from plan if available
  if (parsedPlan) {
    // planContent arrives as JSON string from service layer (maintains layer separation)
    // Parse to access structured fields like description, filesToModify, etc.
    sections.TODO = `**Current Step**: ${parsedPlan.description || 'N/A'}
**Files to modify**: ${parsedPlan.filesToModify?.join(', ') || 'N/A'}
**Success Criteria**: ${parsedPlan.successCriteria?.map((c: string) => `- ${c}`).join('\n') || 'N/A'}`;

    // Add constraints if present
    if (parsedPlan.constraints) {
      const constraintsText = Object.entries(parsedPlan.constraints)
        .map(([key, value]) => `- ${key}: ${String(value)}`)
        .join('\n');
      sections.CONSTRAINTS = constraintsText;
    }

    // Add success criteria if present
    if (parsedPlan.successCriteria && parsedPlan.successCriteria.length > 0) {
      const criteriaText = parsedPlan.successCriteria.map((c: string) => `- ${c}`).join('\n');
      sections.SUCCESS_CRITERIA = criteriaText;
    }
  } else if (planContent) {
    // Fallback for unparseable plan
    sections.TODO = planContent;
  }

  return formatPromptSections(sections);
}

/**
 * Format error recovery prompt (HLD Page 13)
 *
 * Used when validation fails and we need to fix errors.
 * Provides context about previous attempt and current errors.
 */
export async function buildErrorRecoveryPrompt(
  intent: IntentSpec,
  rankedSnippets: RankedSnippet[],
  validationErrors: Array<{ code: string; message: string; file?: string; line?: number }>,
  previousAttempt: { patch?: string; explanation?: string },
  errorHistory: unknown[],
  iteration: number,
  confidence: number,
  fileReferences: string[]
): Promise<string> {
  // Load system prompt
  const codingSystemPrompt = await loadPrompt('generate-code.context');

  // Format error context
  const errorContext = validationErrors
    .map(
      (err) => `${err.code}: ${err.message}${err.file ? ` at ${err.file}:${err.line || '?'}` : ''}`
    )
    .join('; ');

  // Replace variables in SYSTEM prompt
  const systemPrompt = formatPrompt(codingSystemPrompt, {
    query: intent.query,
    currentStep: 'Fix validation errors',
    planContext: '',
    researchContext: '',
    errorContext: errorContext,
    iteration: iteration.toString(),
  });

  const sections: Record<string, string> = {
    SYSTEM: systemPrompt,
    TASK: `Fix validation errors for: ${intent.query}`,
    CONTEXT: formatCodeSnippets(rankedSnippets),
    CURRENT_ERRORS: validationErrors
      .map(
        (err, idx) =>
          `**Error ${idx + 1}** (${err.code})
Location: ${err.file ? `${err.file}:${err.line || '?'}` : 'unknown'}
Message: ${err.message}`
      )
      .join('\n\n'),
    FIX_GUIDANCE: `Analyze the errors and fix them:

1. Review each error carefully
2. Understand what caused the failure
3. Make targeted fixes without breaking other functionality
4. Ensure fixes address root causes, not just symptoms
5. Validate changes match success criteria

${formatMetadataSummary(rankedSnippets, fileReferences, confidence, iteration)}`,
  };

  // Add error history if available
  if (errorHistory.length > 0) {
    sections.ERROR_HISTORY = formatErrorHistory(errorHistory);
  }

  // Add previous attempt information
  if (previousAttempt.patch || previousAttempt.explanation) {
    sections.PREVIOUS_ATTEMPT = `**What was tried**:
${previousAttempt.explanation || 'No explanation available'}

**Patch applied**:
\`\`\`diff
${previousAttempt.patch || 'No patch available'}
\`\`\``;
  }

  return formatPromptSections(sections);
}

/**
 * Format implementation prompt with human feedback (HLD Page 14)
 *
 * Used when human provides guidance during implementation.
 * Includes HUMAN_FEEDBACK section with the guidance.
 */
export async function buildImplementPromptWithFeedback(
  intent: IntentSpec,
  rankedSnippets: RankedSnippet[],
  researchContent: string | null,
  planContent: string | null,
  humanGuidance: string,
  iteration: number,
  confidence: number,
  fileReferences: string[]
): Promise<string> {
  // Load system prompt
  const codingSystemPrompt = await loadPrompt('generate-code.context');

  // Parse current step from plan if available
  let currentStep = 'N/A';
  if (planContent) {
    try {
      const plan = JSON.parse(planContent) as ParsedPlanStep;
      currentStep = plan.description || 'N/A';
    } catch {
      // Ignore parsing errors
    }
  }

  // Replace variables in SYSTEM prompt
  const systemPrompt = formatPrompt(codingSystemPrompt, {
    query: intent.query,
    currentStep,
    planContext: planContent || '',
    researchContext: researchContent || '',
    errorContext: undefined, // No errors when incorporating human feedback
    iteration: iteration.toString(),
  });

  const sections: Record<string, string> = {
    SYSTEM: systemPrompt,
    TASK: intent.query || '',
    HUMAN_FEEDBACK: humanGuidance,
    CONTEXT: formatCodeSnippets(rankedSnippets),
    INSTRUCTIONS: `Incorporate the human feedback into your implementation:

1. Carefully read and understand the human guidance
2. Follow the suggested approach or patterns
3. Check any files mentioned in the feedback
4. Make changes that align with the guidance
5. Ensure changes are consistent with existing codebase

${formatMetadataSummary(rankedSnippets, fileReferences, confidence, iteration)}`,
  };

  // NOTE: researchContent is already embedded in systemPrompt via {{researchContext}} in implement.md.
  // Do NOT add a separate RESEARCH section here — that would duplicate it.

  // Add current step from plan if available
  if (planContent) {
    try {
      // planContent arrives as JSON string from service layer (maintains layer separation)
      // Parse to access structured fields like description, filesToModify, etc.
      const plan = JSON.parse(planContent) as ParsedPlanStep;
      sections.TODO = `**Current Step**: ${plan.description || 'N/A'}
**Files to modify**: ${plan.filesToModify?.join(', ') || 'N/A'}`;

      // Add success criteria if present
      if (plan.successCriteria && plan.successCriteria.length > 0) {
        sections.SUCCESS_CRITERIA = plan.successCriteria.map((c: string) => `- ${c}`).join('\n');
      }
    } catch {
      sections.TODO = planContent;
    }
  }

  return formatPromptSections(sections);
}

/**
 * Format code snippets section (shared across stages)
 */
function formatCodeSnippets(rankedSnippets: RankedSnippet[]): string {
  if (rankedSnippets.length === 0) {
    return `# Context\nNo code snippets available.`;
  }

  const sections: string[] = [`# Context\nRelevant code from codebase:`];

  rankedSnippets.forEach((snippet, idx) => {
    const lineRange = snippet.provenance.source.line_range;
    const location = snippet.provenance.source.file
      ? `${snippet.provenance.source.file}${lineRange ? `:${lineRange[0]}-${lineRange[1]}` : ''}`
      : 'unknown';
    sections.push(`## Snippet ${idx + 1} - ${location}\n${snippet.content}`);
  });

  return sections.join('\n\n');
}

/**
 * Format metadata summary section (shared across stages)
 */
function formatMetadataSummary(
  rankedSnippets: RankedSnippet[],
  fileReferences: string[],
  confidence: number,
  iteration: number
): string {
  return (
    `# Context Summary\n\n` +
    `- Total snippets: ${rankedSnippets.length}\n` +
    `- Files referenced: ${fileReferences.length}\n` +
    `- Average relevance: ${confidence.toFixed(2)}\n` +
    `- Iteration: ${iteration}`
  );
}

/**
 * Format error history (for implementation retries)
 */
function formatErrorHistory(errorHistory: unknown[]): string {
  return errorHistory
    .slice(-2)
    .map((err, idx) => {
      if (typeof err === 'object' && err !== null && 'errors' in err) {
        const validationResult = err as { errors?: Array<{ type: string; message: string }> };
        const errorSummary = validationResult.errors
          ?.map((e) => `  - ${e.type}: ${e.message}`)
          .join('\n');
        return `Attempt ${idx + 1}:\n${errorSummary}`;
      }
      return `Attempt ${idx + 1}: ${JSON.stringify(err)}`;
    })
    .join('\n\n');
}
