/**
 * NODE 8: updateContextWithErrors
 *
 * READ: STM error history
 * analyze errors
 * targeted retrieval
 * compress old context
 * update todo.md with errors
 * cm.updateContextWithErrors
 * Output: updated contextBundle
 * Output: retryCount++
 * WRITE: STM error logged
 */

import type { CodingStateType } from '@/agents/graphs/coding/state';
import type { ValidationError, ValidationResult } from '@/agents/types/contracts';
import { loadPrompt } from '@/agents/utils/prompt-loader';
import { formatPrompt } from '@/agents/utils/formatting';

/**
 * Build error guidance context for LLM code generation using prompt template
 * Formats validation errors as actionable instructions to avoid repeating mistakes
 */
async function buildErrorGuidanceContext(
  validationErrors: ValidationError[],
  validationResult: ValidationResult,
  iteration: number,
  recommendations: string[] = []
): Promise<string> {
  const errorsByCategory = groupErrorsByCategory(validationErrors);
  const criticalErrors = validationErrors.filter(
    (e) => e.severity === 'critical' || e.severity === 'error'
  );
  const warnings = validationErrors.filter(
    (e) => e.severity === 'warning' || e.severity === 'info'
  );

  // Format critical errors for template
  const criticalErrorsText =
    criticalErrors.length > 0
      ? criticalErrors
          .map((error, idx) => {
            let errorText = `${idx + 1}. **${error.code}**: ${error.message}`;
            if (error.file) {
              errorText += `\n   📁 File: \`${error.file}\`${error.line ? ` (line ${error.line})` : ''}`;
            }
            if (error.fixable) {
              errorText += `\n   🔧 **ACTION REQUIRED**: This error is fixable - implement the suggested solution`;
            }
            return errorText;
          })
          .join('\n\n')
      : 'No critical errors found.';

  // Format warnings for template
  const warningsText =
    warnings.length > 0
      ? warnings
          .slice(0, 5)
          .map((warning, idx) => {
            let warningText = `${idx + 1}. **${warning.code}**: ${warning.message}`;
            if (warning.file) {
              warningText += `\n   📁 File: \`${warning.file}\``;
            }
            return warningText;
          })
          .join('\n') +
        (warnings.length > 5 ? `\n   ... and ${warnings.length - 5} more warnings` : '')
      : '';

  //Format recommendations for the prompt
  const recommendationsText = recommendations.length > 0
    ? recommendations.map((rec, idx) => `${idx + 1}. ${rec}`).join('\n')
    : 'No specific recommendations available.';

  console.log(`[BuildErrorGuidance] Including ${recommendations.length} recommendations in error guidance`);

  // Load and format the error guidance template
  const template = await loadPrompt('update-errors.user');

  return formatPrompt(template, {
    iteration: iteration.toString(),
    validationScore: ((validationResult.score || 0) * 100).toFixed(1),
    criticalErrorsText,
    warningsText,
    errorCategories: Object.keys(errorsByCategory).join(', '),
    validationReport: validationResult.report || '',
    hasErrorCategories: Object.keys(errorsByCategory).length > 0 ? 'true' : 'false',
    hasWarnings: warnings.length > 0 ? 'true' : 'false',
    hasValidationReport: validationResult.report ? 'true' : 'false',
    recommendations: recommendationsText,
  });
}

/**
 * Group errors by their category/code for better organization
 */
function groupErrorsByCategory(errors: ValidationError[]): Record<string, ValidationError[]> {
  return errors.reduce(
    (groups, error) => {
      const category = error.code.split('_')[0] || 'OTHER';
      if (!groups[category]) {
        groups[category] = [];
      }
      groups[category].push(error);
      return groups;
    },
    {} as Record<string, ValidationError[]>
  );
}

export async function updateContextWithErrorsNode(
  state: CodingStateType
): Promise<Partial<CodingStateType>> {
  const { validationResult, iteration = 0, validationRetryCount = 0 } = state;

  // Check if validation result exists and has errors
  if (!validationResult) {
    return {
      validationRetryCount: validationRetryCount + 1,
      timestamp: new Date(),
    };
  }

  const validationErrors: ValidationError[] = [];

  // Extract errors from validation result
  if (validationResult.errors && validationResult.errors.length > 0) {
    validationErrors.push(...validationResult.errors);
  }

  // Extract warnings as lower severity errors if they exist
  if (validationResult.warnings && validationResult.warnings.length > 0) {
    validationErrors.push(...validationResult.warnings);
  }

  // Extract recommendations from validation result
  const currentRecommendations = validationResult.recommendations || [];
  console.log(`[UpdateContextWithErrors] Iteration ${iteration + 1} - Processing ${validationErrors.length} errors and ${currentRecommendations.length} recommendations`);

  // Create error history entry formatted as LLM guidance
  const errorContext = await buildErrorGuidanceContext(
    validationErrors,
    validationResult,
    iteration,
    currentRecommendations
  );

  // Convert ValidationError[] to the expected format for errorHistory
  const errorHistoryErrors = validationErrors.map((e) => ({
    message: e.message,
    code: e.code,
    severity: e.severity,
  }));

  const errorHistoryEntry = {
    type: 'validation_error',
    step: state.currentStepIndex,
    timestamp: new Date(),
    feedback: errorContext,
    errors: errorHistoryErrors,
  };
  return {
    errorHistory: [errorHistoryEntry],
    currentStepIndex: 0,
    validationRetryCount: validationRetryCount + 1,
    timestamp: new Date(),
  };
}
