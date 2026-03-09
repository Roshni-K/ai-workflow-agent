import { CodingStateType } from '@/agents/graphs/coding/state';

export type NodeType =
  | 'research'
  | 'planning'
  | 'codegen'
  | 'code_generation'
  | 'code_validation'
  | 'context_update'
  | 'complete';

export enum ValidationAction {
  PASS = 'pass',
  RETRY = 'retry',
  ESCALATE = 'escalate',
  EXPAND_CONTEXT = 'expand_context',
  FAIL = 'fail',
}

export interface ValidationError {
  code: string;
  message: string;
  severity: 'info' | 'warn' | 'error' | 'critical';
  data?: Record<string, unknown>;
}

export interface ValidationMetrics {
  [name: string]: number;
}

export interface ValidationResult {
  node: NodeType;
  stage: 'build' | 'runtime';
  passed: boolean;
  action: ValidationAction;
  nextNode?: NodeType;
  errors: ValidationError[];
  metrics: ValidationMetrics;
  contextUpdate?: string;
}

export interface ValidationDecision {
  node: string;
  stage: 'build' | 'runtime';
  passed: boolean;
  action: ValidationAction;
  nextNode?: string;
  errors: string[];
  warnings: string[];
  metrics: Record<string, number>;
}

export interface ValidationContext {
  nodeType: NodeType;
  intent: string;
  researchOutput?: string;
  planOutput?: string;
  codeGenOutput?: string;
  contextUpdateOutput?: string;
  retrievedDocs?: string[];
  relevantFiles?: string[];
  repoIndex?: CodebaseIndex;
  previousFailures?: ValidationError[];
  contextUpdate?: string;
  data?: {
    // Single file generation (legacy)
    generatedCode?: string;
    language?: string;
    expectedApis?: string[];
    expectedIntegrations?: string[];
    performanceRequirements?: {
      maxComplexity?: number;
      maxDepth?: number;
    };

    // Multi-file generation
    multiFileOutput?: MultiFileCodeGenOutput;
    projectStructure?: ProjectStructure;
    expectedFiles?: string[];
    integrationPoints?: string[];
  };
  metrics?: Record<string, unknown>;
}

export interface CodebaseIndex {
  fileExists(path: string): Promise<boolean>;
  functionExists(path: string, fn: string): Promise<boolean>;
  moduleExists(name: string): Promise<boolean>;
}

// Multi-file code generation types
export interface GeneratedFile {
  path: string;
  content: string;
  type: 'source' | 'test' | 'config' | 'documentation';
  language: string;
  dependencies?: string[];
  size?: number;
}

export interface FileRelationship {
  source: string;
  target: string;
  type: 'imports' | 'tests' | 'configures' | 'documents' | 'extends';
  strength?: number; // 0-1, how tightly coupled
}

export interface MultiFileCodeGenOutput {
  files: GeneratedFile[];
  manifest: {
    mainFiles: string[]; // Primary implementation files
    testFiles: string[]; // Test files
    configFiles: string[]; // Configuration files
    documentationFiles: string[]; // Documentation files
  };
  relationships: FileRelationship[];
  metadata?: {
    totalLines: number;
    complexity: number;
    estimatedEffort: string;
  };
}

export interface ProjectStructure {
  rootPath: string;
  patterns: {
    sourcePattern: string;
    testPattern: string;
    configPattern: string;
  };
  conventions: {
    namingStyle: 'camelCase' | 'kebab-case' | 'PascalCase';
    testSuffix: string;
    indexFiles: boolean;
  };
}

export interface MetricEngineResult {
  metrics: ValidationMetrics;
  errors: ValidationError[];
}

export interface MetricConfig {
  name: string;
  threshold: number; // Pass/fail threshold
  weight: number; // Importance in overall score
  stage: 'build' | 'runtime';
}

import type { LangGraphRunnableConfig } from '@langchain/langgraph';

export interface MetricPlugin {
  name: string;
  stage: 'build' | 'runtime';
  threshold: number; // Pass/fail threshold
  weight: number; // Importance in overall score
  compute(ctx: Partial<CodingStateType>, config?: LangGraphRunnableConfig): Promise<EnhancedMetricResult>;
}

export interface AggregatedMetricResult {
  node: NodeType;
  build: ValidationMetrics;
  runtime: ValidationMetrics;
  errors: ValidationError[];
}

export interface PolicyProfile {
  node: NodeType;
  thresholds: Record<string, number>; // simple >= thresholds
  composite?: {
    metrics: { name: string; weight: number }[];
    pass: number; // composite score >= pass => PASS
    retry: number; // composite score >= retry => RETRY else ESCALATE
  };
  criticalFailures?: Record<string, ValidationAction>; // error code => forced action
}

export interface NodeValidatorPlugin {
  node: NodeType;
  metrics: MetricPlugin[];
}

// EnhancedMetricResult aligns structurally with ValidationResult while
// retaining extended diagnostic fields for richer feedback.
export interface EnhancedMetricResult {
  score: number; // Alias for value (for ValidationResult parity)
  passed: boolean; // Threshold evaluation
  // Contract-aligned diagnostic arrays
  errors: ValidationError[]; // Error diagnostics (mapped from issues)
  warnings: ValidationError[]; // Warning diagnostics
  report?: string; // Human-readable summary/assessment
  // Extended fields
  recommendations?: string[]; // Improvement suggestions
  details?: Record<string, unknown>; // Counts, densities, file breakdown, etc.
}

export interface MetricIssue {
  type: 'error' | 'warning' | 'info';
  severity: 'critical' | 'major' | 'minor';
  category: string;
  message: string;
  location?: { line?: number; column?: number; file?: string; function?: string };
  suggestion: string;
  code?: string;
  priority?: number; // 1-10, higher is more important
}

export interface CodeChange {
  type: 'add' | 'modify' | 'remove' | 'rename';
  target: string; // Function name, class name, etc.
  location?: { line?: number; file?: string };
  description: string;
  example?: string; // Example of correct implementation
}

type MetricKind = 'completeness' | 'documentation' | 'naming' | 'error_handling';

export interface MissingInputOptions {
  codeContext?: string;
  planSummary?: string;
  metric: MetricKind;
  customMessage?: string;
  customSuggestion?: string;
  customReport?: string;
  customCode?: string;
}

export interface PlanComponents {
  planFunctions: RegExpMatchArray[];
  planClasses: RegExpMatchArray[];
  planTypes: RegExpMatchArray[];
}

export interface FileDiffResult {
  filePath: string;
  action: 'create' | 'update' | 'delete';
  diff: string;
  hasChanges: boolean;
  isNewFile: boolean;
  linesAdded: number;
  linesRemoved: number;
  error?: string;
}

export type CodeContextResult = {
  patchOverview: {
    explanation: string | null;
    totalFiles: number;
    filesChanged: number;
    newFiles: number;
    linesAdded: number;
    linesRemoved: number;
  };
  files: Array<{
    path: string;
    action: 'create' | 'update' | 'delete';
    status: 'new' | 'modified';
    changes: {
      hasChanges: boolean;
      linesAdded: number;
      linesRemoved: number;
    };
    diff: string | null;
    error: string | null;
  }>;
} | { error: string };


export type ProjectSummaryResult = {
  repository: {
    path: string;
    changedFilesCount: number;
  };
  fileCategories: {
    main: string[];
    test: string[];
    config: string[];
    documentation: string[];
  };
  dependencies: {
    relationships: Record<string, string[]>;
    totalImports: number;
  };
} | { error: string };
