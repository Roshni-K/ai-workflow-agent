import { CodingStateType } from '@/agents/graphs/coding/state';
import type { MetricPlugin, ValidationError } from '../types';
import type { ValidationResult as ContractValidationResult } from '@/agents/types/contracts';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import {
  computeWeightedScore,
  toInternalErrorFromIssue,
  computeCompositeScore,
  splitErrors,
  toContractError,
  formatValidationReport,
  tracedMetricCompute,
} from './metric-helpers';
import { overallScoreThreshold } from '../configs/metricConfigs';

export class MetricEngine {
  private registeredMetrics: MetricPlugin[] = [];
  constructor(initialMetrics: MetricPlugin[] = []) {
    this.registeredMetrics = initialMetrics.slice();
  }

  registerMetric(metric: MetricPlugin): void {
    this.registeredMetrics.push(metric);
  }

  getRegisteredMetrics(): MetricPlugin[] {
    return this.registeredMetrics.slice();
  }

  async run(
    codingState: Partial<CodingStateType>,
    config?: LangGraphRunnableConfig
  ): Promise<ContractValidationResult> {

    // Collect per-metric weighted values and normalized issues
    const weightedMetricValues: Record<string, number> = {};
    const internalIssues: ValidationError[] = [];
    const collectedRecommendations: string[] = [];
    const individualMetricResults: Record<string, { score: number; passed: boolean }> = {};

    for (const metric of this.registeredMetrics) {
      try {
        console.log(`[MetricEngine] Running metric: ${metric.name}`);
        const metricResult = await tracedMetricCompute(metric, codingState, config);
        console.log(`[MetricEngine] Metric ${metric.name} result:`, metricResult);
        const weightedScore = computeWeightedScore(metricResult.score, metric.weight);
        weightedMetricValues[metric.name] = weightedScore;
        
        // Check if individual metric passes its threshold
        const threshold = metric.threshold;
        const individualPassed = metricResult.score >= threshold;
        
        individualMetricResults[metric.name] = {
          score: metricResult.score,
          passed: individualPassed
        };

        // If individual metric fails, add it as an error
        if (!individualPassed) {
          console.error(`[MetricEngine] Metric ${metric.name} failed:`, metricResult);  
          console.error(`Metric ${metric.name} failed threshold: score ${metricResult.score.toFixed(3)} < ${threshold}`);
        }

        // Normalize and attach context to errors
        if (metricResult.errors?.length) {
          internalIssues.push(
            ...metricResult.errors.map((error) =>
              toInternalErrorFromIssue(error, metric.name, weightedScore, false)
            )
          );
        }
        // Normalize and attach context to warnings
        if (metricResult.warnings?.length) {
          internalIssues.push(
            ...metricResult.warnings.map((warning) =>
              toInternalErrorFromIssue(warning, metric.name, weightedScore, true)
            )
          );
        }

        // Collect metric-level recommendations
        if (metricResult?.recommendations?.length) {
          collectedRecommendations.push(
            ...metricResult.recommendations.map((rec) => `[${metric.name}] ${rec}`)
          );
        }
        
        console.log(`[MetricEngine] Metric ${metric.name} - Score: ${metricResult.score}, Passed: ${individualPassed}, Weighted: ${weightedScore}`);
      } catch (e) {

        weightedMetricValues[metric.name] = 0;
        individualMetricResults[metric.name] = { score: 0, passed: false };
        
        internalIssues.push({
          code: 'METRIC_COMPUTATION_ERROR',
          message: `Failed to compute metric ${metric.name}: ${e instanceof Error ? e.message : 'Unknown error'}`,
          severity: 'critical',
          data: { metric: metric.name },
        });
      }
    }

    // Composite weighted score
    const compositeScore = computeCompositeScore(weightedMetricValues, this.registeredMetrics);
    
    // Check if all individual metrics pass their thresholds
    const allIndividualMetricsPassed = Object.values(individualMetricResults).every(result => result.passed);
    
    // Overall composite threshold (configurable)
    const compositeScorePassed = compositeScore >= overallScoreThreshold;

    const {
      warnings: warningsInternal,
      errors: errorsInternal,
      hasCritical,
    } = splitErrors(internalIssues);

    // Overall pass condition: all individual metrics pass AND composite score passes AND no critical errors
    const passed = allIndividualMetricsPassed && compositeScorePassed && !hasCritical;

    const errorsMapped = errorsInternal.map(toContractError);
    const warningsMapped = warningsInternal.map(toContractError);

    const report = formatValidationReport(
      Object.keys(weightedMetricValues).length,
      compositeScore,
      errorsMapped.length,
      warningsMapped.length,
      hasCritical,
      allIndividualMetricsPassed,
      compositeScorePassed
    );

    console.log(`[MetricEngine] Collected ${collectedRecommendations.length} recommendations for next iteration:`, collectedRecommendations);

    return {
      passed,
      score: compositeScore,
      errors: errorsMapped,
      warnings: warningsMapped,
      recommendations: collectedRecommendations,
      report,
    };
  }
}
