import { CodingStateType } from '@/agents/graphs/coding/state';
import { traceFunction } from '../../tracing';
import type { EnhancedMetricResult, MetricPlugin, ValidationError } from '../types';
import type { ValidationError as ContractValidationError } from '@/agents/types/contracts';
import { LangGraphRunnableConfig } from '@langchain/langgraph';

/**
 * Compute a metric's weighted score safely.
 * Falls back to 0 when score or weight are not provided.
 */
export function computeWeightedScore(score?: number, weight?: number): number {
  const base = typeof score === 'number' ? score : 0;
  const w = typeof weight === 'number' ? weight : 1;
  return base * w;
}

/**
 * Merge metric context and normalize severity for warnings.
 */
export function toInternalErrorFromIssue(
  issue: ValidationError,
  metricName: string,
  weightedScore: number,
  isWarning: boolean
): ValidationError {
  const normalizedSeverity: ValidationError['severity'] = isWarning
    ? issue.severity === 'critical'
      ? 'critical'
      : 'warn'
    : issue.severity;

  return {
    ...issue,
    severity: normalizedSeverity,
    data: {
      ...(issue.data || {}),
      metric: metricName,
      weightedScore,
      ...(isWarning ? { isWarning: true } : {}),
    },
  };
}

/**
 * Extract a location object from an error's data payload, if present.
 */
export function extractLocation(
  data?: unknown
): { file?: string; line?: number; column?: number } | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const maybe = (data as Record<string, unknown>).location;
  if (!maybe || typeof maybe !== 'object') return undefined;
  const raw = maybe as { file?: unknown; line?: unknown; column?: unknown };
  return {
    file: typeof raw.file === 'string' ? raw.file : undefined,
    line: typeof raw.line === 'number' ? raw.line : undefined,
    column: typeof raw.column === 'number' ? raw.column : undefined,
  };
}

/**
 * Map internal validation errors to contract-level errors for reporting.
 */
export function toContractError(e: ValidationError): ContractValidationError {
  const loc = extractLocation(e.data);
  return {
    code: e.code,
    severity: e.severity === 'warn' || e.severity === 'info' ? 'warning' : 'error',
    message: e.message,
    file: loc?.file,
    line: loc?.line,
    column: loc?.column,
    fixable: Boolean((e.data as Record<string, unknown>)?.suggestion),
  };
}

/**
 * Compute composite weighted score: sum(weighted)/sum(weights).
 */
export function computeCompositeScore(
  weightedValues: Record<string, number>,
  metrics: MetricPlugin[]
): number {
  let totalWeighted = 0;
  let totalWeight = 0;
  for (const m of metrics) {
    const weightedScore = weightedValues[m.name];
    if (typeof weightedScore === 'number') {
      totalWeighted += weightedScore;
      totalWeight += m.weight;
    }
  }
  
  // Avoid division by zero
  return totalWeight > 0 ? totalWeighted / totalWeight : 0;
}

/**
 * Split errors into warnings vs. errors and detect any critical.
 */
export function splitErrors(internal: ValidationError[]): {
  warnings: ValidationError[];
  errors: ValidationError[];
  hasCritical: boolean;
} {
  const warnings = internal.filter((e) => e.severity === 'warn' || e.severity === 'info');
  const errors = internal.filter((e) => e.severity === 'error' || e.severity === 'critical');
  const hasCritical = errors.some((e) => e.severity === 'critical');
  return { warnings, errors, hasCritical };
}

/**
 * Create a human-readable validation report string.
 */
export function formatValidationReport(
  metricsCount: number,
  compositeScore: number,
  errorsCount: number,
  warningsCount: number,
  hasCritical: boolean,
  allIndividualsPassed?: boolean,
  compositeScorePassed?: boolean
): string {
  const lines: string[] = [
    'Validation Report',
    `Metrics evaluated: ${metricsCount}`,
    `Composite Score: ${compositeScore.toFixed(3)}`,
    `Individual metrics passed: ${allIndividualsPassed ? 'Yes' : 'No'}`,
    `Composite threshold passed: ${compositeScorePassed ? 'Yes' : 'No'}`,
    `Errors: ${errorsCount} | Warnings: ${warningsCount}`,
    hasCritical ? 'Critical failures present.' : 'No critical failures.',
  ];
  return lines.join('\n');
}


// Traced wrapper for metric.compute() calls
export const tracedMetricCompute = traceFunction<
  [MetricPlugin, Partial<CodingStateType>],
  EnhancedMetricResult
>(
  async (
    metric: MetricPlugin,
    codingState: Partial<CodingStateType>,
    config?: LangGraphRunnableConfig
  ) => {
    return metric.compute(codingState, config);
  },
  (metric) => `metric-${metric.name}`,
  (metric, codingState) => ({
    metricName: metric.name,
    sessionId: codingState.threadId,
  }),
  (result) => ({
    score: result.score,
    passed: result.passed,
  })
);

