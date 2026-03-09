/**
 * Context Manager Service
 *
 * Functional API for building LLM context intelligently.
 * Uses deterministic retrieval pipelines (no ReAct agent).
 */

import type {
  IntentSpec,
  ContextBundle,
  ResearchDoc,
  ExecutionPlan,
  ValidationResult,
  Patch,
  RankedSnippet,
} from '@/agents/types/contracts';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { DEFAULT_USER_ID } from '@/agents/constants';
import { RetrievalSystem } from '@/agents/services/retrieval/index';
import { traceClass } from '@/agents/services/tracing';
import {
  buildResearchPrompt,
  buildQAPrompt,
  buildPlanPrompt,
  buildImplementPrompt,
  buildErrorRecoveryPrompt,
  buildImplementPromptWithFeedback,
} from './prompt-builder';
import { loadPrompt } from '@/agents/utils/prompt-loader';
import {
  rankSnippets,
  truncateToFit,
  calculateConfidence,
  applyBudgetWithSummarization,
} from './ranking';
import {
  convertToRankedSnippet,
  convertGrepResultToRankedSnippet,
  convertFileContentToRankedSnippet,
  extractFilesFromGuidance,
} from '@/agents/utils/context/index';
import { parseTarget, grepInRepo, readFromRepo } from '@/agents/utils/repository-resolver';
import { getRepository } from '@/agents/services/memory';
import { retrieveMemories, embedQuery } from '@/agents/services/memory/retriever';
import { readFile } from 'fs/promises';
import { join } from 'path';
import { estimateTokens } from '@/agents/utils/token-counter';
import chalk from 'chalk';
import * as stream from '@/agents/utils/status-writer';
import { StatusIcon } from '@/agents/utils/status-writer';
import {
  LOW_CONFIDENCE_THRESHOLD,
  PLANNING_BASE_CONFIDENCE,
  HUMAN_FEEDBACK_CONFIDENCE,
  ERROR_CONTEXT_CONFIDENCE,
  IMPLEMENTATION_BASE_CONFIDENCE,
  QA_FULL_MODE_BASE_SCORE,
  QA_NORMAL_MODE_BASE_SCORE,
  QA_SEARCH_LIMIT_FULL,
  QA_SEARCH_LIMIT_NORMAL,
  RESEARCH_BASE_SCORE,
} from './constants';

// ============================================================================
// Service Singletons
// ============================================================================

/**
 * Create retrieval system with tracing context
 * Creates new instance per request for proper session isolation
 * Trace is automatically extracted from config by traceClass internally
 *
 * @param threadId - Optional thread ID for session tracking
 * @param config - Config with trace information (extracted automatically by traceClass)
 */
function getRetrievalSystem(threadId?: string, config?: LangGraphRunnableConfig): RetrievalSystem {
  // Pass config to traceClass - it will extract trace internally
  return traceClass(
    new RetrievalSystem(),
    {
      sessionId: threadId || `context-manager-${Date.now()}`,
      metadata: {
        service: 'context-manager',
        operation: 'retrieval',
      },
    },
    {
      semanticSearch: {
        operationName: 'semantic-search',
        useVertexTracing: true,
        getMetadata: (args) => ({
          query: typeof args[0] === 'string' ? args[0] : undefined,
          options: args[1] || {},
        }),
      },
      search: {
        operationName: 'search',
        useVertexTracing: true,
        getMetadata: (args) => ({
          query: typeof args[0] === 'string' ? args[0] : undefined,
          options: args[1] || {},
        }),
      },
    },
    config
  );
}

// ============================================================================
// Internal Types
// ============================================================================

/**
 * Single step within an execution plan
 */
interface ExecutionStep {
  description: string;
  filesToModify?: string[];
}

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Creates a token stats object using accurate token estimation
 * @param promptText - The text to estimate tokens for
 * @returns TokenStats object with input, output, and total counts
 */
function createTokenStats(promptText: string): ContextBundle['tokenStats'] {
  const tokens = estimateTokens(promptText);
  return {
    input: tokens,
    output: 0,
    total: tokens,
  };
}

// ============================================================================
// Public API
// ============================================================================

/**
 * Build Q&A Context
 *
 * Used by: Q&A subgraph buildContext node
 * Retrieves: Code snippets via semantic search + LTM recall
 * Returns: Context bundle for answering questions
 *
 * @param intent - User's question intent
 * @param threadId - Session identifier for memory access
 * @param repoName - Optional repository name filter
 * @param fullMode - If true, uses expanded search for low confidence
 * @param config - LangGraph config with trace information
 * @returns Context bundle with ranked snippets and formatted prompt
 */
export async function buildQAContext(
  intent: IntentSpec,
  threadId: string,
  repoName?: string | null,
  fullMode: boolean = false,
  config?: LangGraphRunnableConfig
): Promise<ContextBundle> {
  // Memory retrieval — kept separate from code snippets (dedicated prompt section)
  const memories: string[] = [];

  try {
    const repoId = repoName ?? undefined;
    const [repo, queryEmbedding] = await Promise.all([getRepository(), embedQuery(intent.query)]);
    const artifacts = await retrieveMemories(
      repo,
      intent.query,
      {
        orgId: 'default',
        repoId,
        userId: DEFAULT_USER_ID,
        limit: 5,
        types: ['episodic', 'fact'],
      },
      { queryEmbedding }
    );

    if (artifacts.length > 0) {
      for (const scored of artifacts) {
        const a = scored.artifact;
        memories.push(`[${a.type}] ${a.title}: ${a.content}`);
      }

      console.log(
        chalk.blue(`🧠 [Memory] Retrieved ${artifacts.length} artifacts for Q&A context`)
      );

      stream.writeInfo(
        config,
        `Retrieved ${artifacts.length} memory artifact${artifacts.length !== 1 ? 's' : ''} for Q&A context`,
        StatusIcon.MEMORY
      );

      // Increment success count — these memories are being used by the LLM
      for (const scored of artifacts) {
        try {
          await repo.incrementSuccessCount(scored.artifact.id);
        } catch {
          /* non-critical */
        }
      }
    }
  } catch (error) {
    console.warn(`[Context Service] Memory retrieval failed for Q&A:`, error);
  }

  // Load domain-specific vocabulary if available based on selected repo
  const domainSpecificVocabulary = await loadPrompt(`domain/${repoName}.context`, undefined, {
    optional: true,
  });

  // Semantic search with different limits based on mode
  const query = intent.query;
  const searchLimit = fullMode ? QA_SEARCH_LIMIT_FULL : QA_SEARCH_LIMIT_NORMAL;
  const documents = await getRetrievalSystem(threadId, config).semanticSearch(query, {
    limit: searchLimit,
    repository: repoName || undefined,
  });

  // Convert to RankedSnippet format
  const semanticSnippets: RankedSnippet[] = documents.map((doc) =>
    convertToRankedSnippet(doc, fullMode ? QA_FULL_MODE_BASE_SCORE : QA_NORMAL_MODE_BASE_SCORE)
  );

  // Rank by relevance (code snippets only — memories are a separate section)
  const ranked = rankSnippets(semanticSnippets, intent);

  // Apply budget with smart summarization
  const tokenBudget = intent.budgets.tokens;
  const { selected } = await applyBudgetWithSummarization(ranked, tokenBudget, query);

  // Calculate confidence
  const confidence = calculateConfidence(selected);

  // Extract file references
  const fileReferences = [
    ...new Set(selected.map((s) => s.provenance.source.file).filter((f): f is string => !!f)),
  ];

  // Build prompt text — memories passed as dedicated section
  const promptText = await buildQAPrompt(
    intent,
    selected,
    0, // iteration
    confidence,
    fileReferences,
    domainSpecificVocabulary,
    memories
  );

  // Log warning if context seems incomplete
  if (confidence < LOW_CONFIDENCE_THRESHOLD) {
    console.warn(
      `[Context Service] Low confidence Q&A (${(confidence * 100).toFixed(0)}%). ` +
        `${fullMode ? 'Already in full mode.' : 'Consider expanding context.'}`
    );
  }

  return {
    promptText,
    iteration: 0,
    snippets: selected,
    provenance: selected.map((s) => s.provenance),
    fileReferences,
    tokenStats: createTokenStats(promptText),
    confidence,
  };
}

/**
 * Build Research Context
 */
export async function buildResearchContext(
  intent: IntentSpec,
  threadId: string,
  repoName?: string | null,
  config?: LangGraphRunnableConfig
): Promise<ContextBundle> {
  console.log(
    `[Context Service] buildResearchContext called with threadId: ${threadId}, repo: ${repoName}`
  );
  console.log(`[Context Service] Starting research context build: ${intent.query ?? 'N/A'}`);

  // Memory retrieval — kept separate from code snippets so they always reach the prompt
  // (matching the pattern used in buildPlanContext)
  const memories: string[] = [];

  try {
    const repoId = repoName ?? undefined;
    const [repo, queryEmbedding] = await Promise.all([getRepository(), embedQuery(intent.query)]);
    const artifacts = await retrieveMemories(
      repo,
      intent.query,
      {
        orgId: 'default',
        repoId,
        userId: DEFAULT_USER_ID,
        limit: 5,
        types: ['episodic', 'fact'],
      },
      { queryEmbedding }
    );

    if (artifacts.length > 0) {
      for (const scored of artifacts) {
        const a = scored.artifact;
        memories.push(`[${a.type}] ${a.title}: ${a.content}`);
      }

      console.log(
        chalk.blue(`🧠 [Memory] Retrieved ${artifacts.length} artifacts from persistent memory`)
      );

      const typeCounts = artifacts.reduce(
        (acc, s) => {
          acc[s.artifact.type] = (acc[s.artifact.type] || 0) + 1;
          return acc;
        },
        {} as Record<string, number>
      );
      const typeCountStr = Object.entries(typeCounts)
        .map(([t, c]) => `${c} ${t}${c !== 1 ? 's' : ''}`)
        .join(', ');

      stream.writeInfo(
        config,
        `Retrieved ${artifacts.length} memory artifact${artifacts.length !== 1 ? 's' : ''} for research context (${typeCountStr})`,
        StatusIcon.MEMORY
      );

      // Increment success count — these memories are being used by the LLM
      for (const scored of artifacts) {
        try {
          await repo.incrementSuccessCount(scored.artifact.id);
        } catch {
          /* non-critical */
        }
      }
    }
  } catch (error) {
    console.warn(`[Context Service] SQLite memory retrieval failed:`, error);
  }

  // Load domain-specific rules as addon context based on selected repo
  // Will return empty string if domain knowledge file doesn't exist for this repo
  const domainSpecificVocabulary = await loadPrompt(`domain/${repoName}.context`, undefined, {
    optional: true,
  });

  // 1. Semantic search for broad exploration (per HLD)
  // Repository filter is applied to scope search to selected repo for better accuracy
  const query = intent.query;
  const documents = await getRetrievalSystem(threadId, config).semanticSearch(query, {
    limit: 20,
    repository: repoName ?? undefined,
  });

  // 2. Convert to RankedSnippet format
  const semanticSnippets: RankedSnippet[] = documents.map((doc) =>
    convertToRankedSnippet(doc, RESEARCH_BASE_SCORE)
  );

  // 3. Rank by relevance and scope match (code snippets only — memories are a separate section)
  const ranked = rankSnippets(semanticSnippets, intent);

  // 4. Apply budget with smart summarization
  const tokenBudget = intent.budgets.tokens;
  const { selected, tokensUsed } = await applyBudgetWithSummarization(ranked, tokenBudget, query);

  // 5. Calculate confidence
  const confidence = calculateConfidence(selected);

  console.log(
    `[Context Service] Research complete. Snippets: ${selected.length}, Memories: ${memories.length}, ` +
      `Tokens: ${tokensUsed}/${tokenBudget}, Confidence: ${confidence.toFixed(2)}`
  );

  // 6. Extract file references from snippets
  const fileReferences = [
    ...new Set(selected.map((s) => s.provenance.source.file).filter((f): f is string => !!f)),
  ];

  // 7. Build prompt text — memories passed as dedicated section (not mixed with code snippets)
  const promptText = await buildResearchPrompt(
    intent,
    selected,
    0, // iteration
    confidence,
    fileReferences,
    domainSpecificVocabulary,
    undefined, // pastResearch
    memories
  );

  // Log warning if context seems incomplete
  if (confidence < LOW_CONFIDENCE_THRESHOLD) {
    console.warn(
      `[Context Service] Low confidence research (${(confidence * 100).toFixed(0)}%). Consider:\n` +
        `  - Expanding search scope\n` +
        `  - Adding more specific areas to intent\n` +
        `  - Ensuring semantic search is configured`
    );
  }

  // TODO: Store successful research patterns to LTM using storeSuccess()

  // 9. Return ContextBundle
  return {
    promptText,
    iteration: 0,
    snippets: selected,
    provenance: selected.map((s) => s.provenance),
    fileReferences,
    tokenStats: createTokenStats(promptText),
    confidence,
  };
}

/**
 * Build Planning Context
 */
export async function buildPlanContext(
  research: ResearchDoc,
  intent: IntentSpec,
  threadId: string,
  previousPlan?: ExecutionPlan,
  planFeedback?: string,
  config?: LangGraphRunnableConfig,
  repoName?: string | null
): Promise<ContextBundle> {
  console.log(`[Context Service] buildPlanContext called with threadId: ${threadId}`);
  console.log(`[Context Service] Starting plan context build: ${intent.query}`);

  if (planFeedback && previousPlan) {
    console.log(`[Context Service] Building plan context WITH previous plan and feedback (retry)`);
  }

  // Old InMemoryStore LTM disabled — using SQLite-backed memory only for clean evaluation
  // try {
  //   const patterns = await recallPatterns(intent.scope.areas, 'CODE_CHANGE', DEFAULT_USER_ID, undefined, config);
  //   ltmMemoryContext = formatMemoryPatterns(patterns);
  // } catch (error) { console.warn(`[Context Service] LTM pattern recall failed:`, error); }

  const memories: string[] = [];

  // SQLite: Retrieve relevant memory artifacts for planning context
  // All types included — the prompt template labels each by type and instructs
  // the LLM to respect priority (guardrail > fact > pattern > episodic > preference)
  try {
    const repoId = repoName ?? undefined;
    const [repo, queryEmbedding] = await Promise.all([getRepository(), embedQuery(intent.query)]);
    const artifacts = await retrieveMemories(
      repo,
      intent.query,
      {
        orgId: 'default',
        repoId,
        userId: DEFAULT_USER_ID,
        limit: 5,
      },
      { queryEmbedding }
    );

    if (artifacts.length > 0) {
      for (const scored of artifacts) {
        const a = scored.artifact;
        memories.push(`[${a.type}] ${a.title}: ${a.content}`);
      }

      // Increment success count — these memories are being used by the LLM
      for (const scored of artifacts) {
        try {
          await repo.incrementSuccessCount(scored.artifact.id);
        } catch {
          /* non-critical */
        }
      }

      const typeCounts = artifacts.reduce(
        (acc, s) => {
          acc[s.artifact.type] = (acc[s.artifact.type] || 0) + 1;
          return acc;
        },
        {} as Record<string, number>
      );
      const typeCountStr = Object.entries(typeCounts)
        .map(([t, c]) => `${c} ${t}${c !== 1 ? 's' : ''}`)
        .join(', ');
      console.log(
        chalk.blue(
          `🛡️ [Memory] Injected ${artifacts.length} memories into plan context (${typeCountStr})`
        )
      );
      stream.writeInfo(
        config,
        `Injected ${artifacts.length} memory item${artifacts.length !== 1 ? 's' : ''} into planning prompt (${typeCountStr})`,
        StatusIcon.MEMORY
      );
    }
  } catch (error) {
    console.warn(`[Context Service] SQLite memory retrieval failed:`, error);
  }

  // Per HLD: Plan phase uses grep/symbol search on research findings
  // NOT semantic search (that's expensive and only for research phase)
  // For now, we use empty snippets - the research content is passed via researchContent parameter
  // TODO: Implement grep-based targeted retrieval for dependencies/imports if needed
  const snippets: RankedSnippet[] = [];
  const confidence = PLANNING_BASE_CONFIDENCE; // Base confidence since we're using research findings
  const fileReferences: string[] = [];

  // Build prompt using section-based formatter (per HLD)
  // Research findings are included in the RESEARCH section
  // Memories are passed separately and rendered in a dedicated {{memoriesSection}}
  const promptText = await buildPlanPrompt(
    intent,
    snippets,
    research.content, // Research content only (memories are separate)
    0, // iteration
    confidence,
    fileReferences,
    previousPlan, // Pass previous plan if retrying
    planFeedback, // Pass feedback if retrying
    undefined, // successfulPatterns
    memories // Memory artifacts passed as dedicated section
  );

  console.log(`[Context Service] Plan complete. Using research findings, no additional retrieval.`);

  return {
    promptText,
    iteration: 0,
    snippets,
    provenance: [],
    fileReferences,
    tokenStats: createTokenStats(promptText),
    confidence,
  };
}

/**
 * Build Implementation Context
 */
export async function buildImplementationContext(
  intent: IntentSpec,
  plan: ExecutionPlan,
  research: ResearchDoc,
  threadId: string,
  iteration: number = 0,
  repoName?: string | null
): Promise<ContextBundle> {
  console.log(
    `[Context Service] buildImplementationContext called with threadId: ${threadId}, repo: ${repoName}`
  );

  // Extract current step for focused context gathering
  const currentStep = plan.steps[plan.currentStepIndex] as ExecutionStep | undefined;
  const currentStepDesc = currentStep?.description || 'current step';

  console.log(
    `[Context Service] Starting implementation context build (iteration ${iteration}): ${currentStepDesc}`
  );

  const fileReferences = currentStep?.filesToModify || [];

  // Per HLD: Implement phase uses Symbol+Grep retrieval
  // NOT semantic search (plan already identified files to modify)
  const snippets: RankedSnippet[] = [];

  if (fileReferences.length > 0 && repoName) {
    try {
      const { resolveRepoPath } = await import('@/lib/repo-manager');
      const repoTarget = await resolveRepoPath(repoName);
      const repoContext = await parseTarget(repoTarget);

      // Search for imports, types, and function signatures in target files
      // This provides context about symbols used in files to modify
      const searchPatterns = [
        'import.*from', // Import statements
        'interface\\s+\\w+', // Type definitions
        'type\\s+\\w+', // Type aliases
        'function\\s+\\w+', // Function declarations
        'class\\s+\\w+', // Class declarations
        'export\\s+', // Exports
      ];

      const grepResults = await Promise.all(
        searchPatterns.map((pattern) =>
          grepInRepo(repoContext, pattern, {
            filePattern: `{${fileReferences.join(',')}}`,
            maxResults: 10,
          })
        )
      );

      // Flatten results and convert to RankedSnippet
      const flatResults = grepResults.flat();
      snippets.push(...flatResults.map((r) => convertGrepResultToRankedSnippet(r, 0.85)));

      console.log(
        `[Context Service] Retrieved ${snippets.length} grep results for implementation context`
      );
    } catch (error) {
      console.warn(`[Context Service] Grep retrieval failed:`, error);
      // Continue with empty snippets - research and plan still provide context
    }
  }

  // Rank and truncate snippets
  const ranked = rankSnippets(snippets, intent);
  const tokenBudget = intent.budgets.tokens;
  const selected = truncateToFit(ranked, tokenBudget);
  const confidence =
    snippets.length > 0 ? calculateConfidence(selected) : IMPLEMENTATION_BASE_CONFIDENCE;

  // Build prompt using section-based formatter (per HLD)
  // Passes research and plan content in appropriate sections
  const promptText = await buildImplementPrompt(
    intent,
    selected,
    research.content, // Research findings
    JSON.stringify(currentStep || plan), // Plan details
    iteration,
    confidence,
    fileReferences
  );

  console.log(
    `[Context Service] Implementation complete. Files to modify: ${fileReferences.length}, Snippets: ${selected.length}, Iteration: ${iteration}`
  );

  return {
    promptText,
    iteration,
    snippets: selected,
    provenance: selected.map((s) => s.provenance),
    fileReferences,
    tokenStats: createTokenStats(promptText),
    confidence,
  };
}

/**
 * Update Context With Errors (for retry)
 *
 * Used by: Coding subgraph updateContextWithErrors node
 * Analyzes: Validation errors + error history
 * Retrieves: Targeted code based on error types
 *
 * @param oldContext - Previous context that failed
 * @param validationResult - Errors from validation
 * @param patch - Failed code patch
 * @returns Updated context bundle with error analysis
 */
export async function updateContextWithErrors(
  oldContext: ContextBundle,
  validationResult: ValidationResult,
  patch: Patch,
  threadId: string,
  repoName?: string | null
): Promise<ContextBundle> {
  console.log(`[Context Service] updateContextWithErrors called with threadId: ${threadId}`);

  // TODO: STM read - Use getConversationHistory(threadId, graph) and getErrorHistory(threadId, graph)
  // to understand full context of errors and previous attempts in this thread

  // Extract error details for targeted context gathering
  const errorFiles = [
    ...new Set(
      validationResult.errors?.map((e) => e.file).filter((f): f is string => Boolean(f)) || []
    ),
  ];
  const errorTypes = [...new Set(validationResult.errors?.map((e) => e.code) || [])];

  console.log(
    `[Context Service] Updating context with errors (iteration ${oldContext.iteration + 1}): ${errorTypes.join(', ')}`
  );

  // Build targeted intent with error files as areas
  const intent: IntentSpec = {
    type: 'CODE_CHANGE',
    query: `Fix ${errorTypes.join(', ')} errors in ${errorFiles.join(', ')}`,
    scope: {
      areas: errorFiles,
      breadth: 'narrow',
    },
    budgets: { tokens: 8000, latency_ms: 30000 },
    confidence: 0.8,
  };

  // Per HLD: Error recovery should use grep for error-specific patterns
  // NOT semantic search. Grep for context around error types in error files
  const snippets: RankedSnippet[] = [];

  if (errorFiles.length > 0 && repoName) {
    try {
      const { resolveRepoPath } = await import('@/lib/repo-manager');
      const repoTarget = await resolveRepoPath(repoName);
      const repoContext = await parseTarget(repoTarget);

      // Build grep patterns based on error types
      const searchPatterns: string[] = [];

      if (errorTypes.includes('TYPECHECK')) {
        // For type errors: search for type definitions, interfaces, imports
        searchPatterns.push('interface\\s+\\w+', 'type\\s+\\w+', 'import.*type', 'import.*from');
      }

      if (errorTypes.includes('LINT')) {
        // For lint errors: search for similar patterns, function definitions
        searchPatterns.push('function\\s+\\w+', 'const\\s+\\w+', 'export\\s+');
      }

      // If no specific patterns, use generic ones
      if (searchPatterns.length === 0) {
        searchPatterns.push('import.*from', 'function\\s+\\w+', 'export\\s+');
      }

      const grepResults = await Promise.all(
        searchPatterns.map((pattern) =>
          grepInRepo(repoContext, pattern, {
            filePattern: `{${errorFiles.join(',')}}`,
            maxResults: 10,
          })
        )
      );

      // Flatten results and convert to RankedSnippet
      const flatResults = grepResults.flat();
      snippets.push(...flatResults.map((r) => convertGrepResultToRankedSnippet(r, 0.75)));

      console.log(
        `[Context Service] Retrieved ${snippets.length} grep results for error recovery context`
      );
    } catch (error) {
      console.warn(`[Context Service] Grep retrieval failed for error recovery:`, error);
      // Continue with empty snippets - error details still provide context
    }
  }

  // Rank and truncate snippets
  const ranked = rankSnippets(snippets, intent);
  const tokenBudget = intent.budgets.tokens;
  const selected = truncateToFit(ranked, tokenBudget);
  const confidence = snippets.length > 0 ? calculateConfidence(selected) : ERROR_CONTEXT_CONFIDENCE;

  // Format validation errors
  const validationErrors = validationResult.errors || [];
  const previousAttempt = {
    patch: patch.diff || '',
    explanation: patch.explanation || '',
  };

  // Build prompt using error recovery formatter (per HLD)
  const promptText = await buildErrorRecoveryPrompt(
    intent,
    selected,
    validationErrors,
    previousAttempt,
    [validationResult],
    oldContext.iteration + 1,
    confidence,
    errorFiles
  );

  // Return ContextBundle with error recovery context
  return {
    promptText,
    iteration: oldContext.iteration + 1,
    snippets: selected,
    provenance: selected.map((s) => s.provenance),
    fileReferences: errorFiles,
    tokenStats: createTokenStats(promptText),
    confidence,
  };
}

/**
 * Incorporate Human Feedback
 *
 * Used by: Coding subgraph incorporateHumanGuidance node
 * Parses: Human guidance for file mentions
 * Retrieves: Additional files mentioned by human
 *
 * @param oldContext - Context before human intervention
 * @param humanGuidance - Human feedback text
 * @returns Updated context bundle with human guidance
 */
export async function incorporateHumanFeedback(
  oldContext: ContextBundle,
  humanGuidance: string,
  threadId: string,
  repoName?: string | null
): Promise<ContextBundle> {
  console.log(`[Context Service] incorporateHumanFeedback called with threadId: ${threadId}`);

  // TODO: STM read - Use getConversationHistory(threadId, graph) to understand full context
  // of human interactions and previous feedback in this thread

  // Extract mentioned files from human guidance
  const suggestedFiles = extractFilesFromGuidance(humanGuidance);

  console.log(
    `[Context Service] Incorporating human feedback (${suggestedFiles.length} files mentioned)`
  );

  // Build intent with human-mentioned files
  const intent: IntentSpec = {
    type: 'CODE_CHANGE',
    query: `Incorporate human feedback`,
    scope: {
      areas: suggestedFiles.length > 0 ? suggestedFiles : [],
      breadth: 'narrow',
    },
    budgets: { tokens: 6000, latency_ms: 30000 },
    confidence: 0.9, // Higher confidence (human guided)
  };

  // Per HLD: Human feedback should use read_file for mentioned files
  // NOT semantic search. Read complete files that human mentioned
  const snippets: RankedSnippet[] = [];

  if (suggestedFiles.length > 0 && repoName) {
    try {
      const { resolveRepoPath } = await import('@/lib/repo-manager');
      const repoTarget = await resolveRepoPath(repoName);
      const repoContext = await parseTarget(repoTarget);

      // Read each mentioned file
      const fileContents = await Promise.all(
        suggestedFiles.map(async (filePath) => {
          try {
            const content = await readFromRepo(repoContext, filePath);
            return { filePath, content };
          } catch (error) {
            console.warn(`[Context Service] Failed to read file ${filePath}:`, error);
            return null;
          }
        })
      );

      // Convert to RankedSnippet
      const validContents = fileContents.filter(
        (result): result is { filePath: string; content: string } => result !== null
      );

      snippets.push(
        ...validContents.map((result) =>
          convertFileContentToRankedSnippet(result.filePath, result.content, 0.9)
        )
      );

      console.log(`[Context Service] Read ${snippets.length} files mentioned in human feedback`);
    } catch (error) {
      console.warn(`[Context Service] File reading failed for human feedback:`, error);
      // Continue with empty snippets - human guidance text still provides context
    }
  }

  // Rank and truncate snippets
  const ranked = rankSnippets(snippets, intent);
  const tokenBudget = intent.budgets.tokens;
  const selected = truncateToFit(ranked, tokenBudget);
  const confidence =
    snippets.length > 0 ? calculateConfidence(selected) : HUMAN_FEEDBACK_CONFIDENCE;

  // Read research and plan from AURA's local workspace if available
  let researchContent: string | null = null;
  let planContent: string | null = null;

  try {
    // Read research.md if referenced
    if (oldContext.fileReferences.some((f) => f.includes('research.md'))) {
      const researchPath = join(process.cwd(), 'workspace', 'research.md');
      researchContent = await readFile(researchPath, 'utf-8');
      console.log('[Context Service] Loaded research.md for human feedback context');
    }

    // Read plan.md if referenced
    if (oldContext.fileReferences.some((f) => f.includes('plan.md'))) {
      const planPath = join(process.cwd(), 'workspace', 'plan.md');
      planContent = await readFile(planPath, 'utf-8');
      console.log('[Context Service] Loaded plan.md for human feedback context');
    }
  } catch (error) {
    console.warn(`[Context Service] Failed to read research/plan files:`, error);
  }

  // Build prompt using feedback formatter (per HLD)
  // Human guidance is included in HUMAN_FEEDBACK section
  const promptText = await buildImplementPromptWithFeedback(
    intent,
    selected,
    researchContent,
    planContent,
    humanGuidance,
    oldContext.iteration,
    confidence,
    suggestedFiles
  );

  // Return ContextBundle with human feedback context
  return {
    promptText,
    iteration: oldContext.iteration,
    snippets: selected,
    provenance: selected.map((s) => s.provenance),
    fileReferences: suggestedFiles,
    tokenStats: createTokenStats(promptText),
    confidence,
  };
}
