// Custom error classes for the AURA system

export class AuraError extends Error {
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(message: string, code: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'AuraError';
    this.code = code;
    this.details = details;
    Error.captureStackTrace(this, AuraError);
  }

  toJSON(): { name: string; message: string; code: string; details?: Record<string, unknown> } {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      details: this.details,
    };
  }
}

export class IntentParsingError extends AuraError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'INTENT_PARSING_ERROR', details);
    this.name = 'IntentParsingError';
  }
}

export class CodeAnalysisError extends AuraError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'CODE_ANALYSIS_ERROR', details);
    this.name = 'CodeAnalysisError';
  }
}

export class CodeGenerationError extends AuraError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'CODE_GENERATION_ERROR', details);
    this.name = 'CodeGenerationError';
  }
}

export class ValidationError extends AuraError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'VALIDATION_ERROR', details);
    this.name = 'ValidationError';
  }
}

export class SearchError extends AuraError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'SEARCH_ERROR', details);
    this.name = 'SearchError';
  }
}

export class LLMError extends AuraError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'LLM_ERROR', details);
    this.name = 'LLMError';
  }
}

export class VectorDBError extends AuraError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'VECTOR_DB_ERROR', details);
    this.name = 'VectorDBError';
  }
}

export class GitOperationError extends AuraError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'GIT_OPERATION_ERROR', details);
    this.name = 'GitOperationError';
  }
}

export class GitHubError extends AuraError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'GITHUB_ERROR', details);
    this.name = 'GitHubError';
  }
}

export class FileOperationError extends AuraError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'FILE_OPERATION_ERROR', details);
    this.name = 'FileOperationError';
  }
}

export class ConfigurationError extends AuraError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'CONFIGURATION_ERROR', details);
    this.name = 'ConfigurationError';
  }
}

export class SecurityError extends AuraError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'SECURITY_ERROR', details);
    this.name = 'SecurityError';
  }
}

export class VectorSearchError extends AuraError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'VECTOR_SEARCH_ERROR', details);
    this.name = 'VectorSearchError';
  }
}

export class IndexingError extends AuraError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'INDEXING_ERROR', details);
    this.name = 'IndexingError';
  }
}

export class StructuralSearchError extends AuraError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'STRUCTURAL_SEARCH_ERROR', details);
    this.name = 'StructuralSearchError';
  }
}

export class ASTParsingError extends AuraError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'AST_PARSING_ERROR', details);
    this.name = 'ASTParsingError';
  }
}

// Error factory functions
export function createIntentParsingError(
  message: string,
  details?: Record<string, unknown>
): IntentParsingError {
  return new IntentParsingError(message, details);
}

export function createCodeAnalysisError(
  message: string,
  details?: Record<string, unknown>
): CodeAnalysisError {
  return new CodeAnalysisError(message, details);
}

export function createCodeGenerationError(
  message: string,
  details?: Record<string, unknown>
): CodeGenerationError {
  return new CodeGenerationError(message, details);
}

export function createValidationError(
  message: string,
  details?: Record<string, unknown>
): ValidationError {
  return new ValidationError(message, details);
}

export function createSearchError(message: string, details?: Record<string, unknown>): SearchError {
  return new SearchError(message, details);
}

export function createLLMError(message: string, details?: Record<string, unknown>): LLMError {
  return new LLMError(message, details);
}

export function createVectorDBError(
  message: string,
  details?: Record<string, unknown>
): VectorDBError {
  return new VectorDBError(message, details);
}

export function createGitOperationError(
  message: string,
  details?: Record<string, unknown>
): GitOperationError {
  return new GitOperationError(message, details);
}

export function createGitHubError(message: string, details?: Record<string, unknown>): GitHubError {
  return new GitHubError(message, details);
}

export function createFileOperationError(
  message: string,
  details?: Record<string, unknown>
): FileOperationError {
  return new FileOperationError(message, details);
}

export function createConfigurationError(
  message: string,
  details?: Record<string, unknown>
): ConfigurationError {
  return new ConfigurationError(message, details);
}

export function createSecurityError(
  message: string,
  details?: Record<string, unknown>
): SecurityError {
  return new SecurityError(message, details);
}

export function createVectorSearchError(
  message: string,
  details?: Record<string, unknown>
): VectorSearchError {
  return new VectorSearchError(message, details);
}

export function createIndexingError(
  message: string,
  details?: Record<string, unknown>
): IndexingError {
  return new IndexingError(message, details);
}

export function createStructuralSearchError(
  message: string,
  details?: Record<string, unknown>
): StructuralSearchError {
  return new StructuralSearchError(message, details);
}

export function createASTParsingError(
  message: string,
  details?: Record<string, unknown>
): ASTParsingError {
  return new ASTParsingError(message, details);
}
