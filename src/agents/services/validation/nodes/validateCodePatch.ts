import type { CodingStateType } from '@/agents/graphs/coding/state';
import type { ValidationResult as ContractValidationResult } from '@/agents/types/contracts';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { MetricEngine } from '../core/MetricEngine';
import CodeGenConfig from '../configs/CodeGenConfig';
import { getSandboxChangesAsPatch } from '@/agents/utils/sandbox-utils';
import { ProgressTracker } from '@/agents/utils/progress-tracker';
import { StatusIcon, writeStatus } from '@/agents/utils/status-writer';
import * as texts from '@/lib/constants/texts';

export async function validateCodePatch(
  state: CodingStateType,
  config?: LangGraphRunnableConfig
): Promise<Partial<CodingStateType>> {
  try {
    if (!state || !state.sandboxDir) {
      throw new Error(
        'Sandbox directory not found in state. Make sure applyPatch node was called first.'
      );
    }

    const tracker = new ProgressTracker(
      config,
      `validate_${state.threadId}`,
      texts.PROGRESS_VALIDATE_RUNNING,
      StatusIcon.CHECK
    );

    const diffId = tracker.start(texts.PROGRESS_VALIDATE_READING_CHANGES, {
      sandboxDir: state.sandboxDir,
    });

    // Get ALL changed files from sandbox git diff and update state
    state.currentPatch = await getSandboxChangesAsPatch(state.sandboxDir);
    console.log(
      `[validateCodePatch] Found ${state.currentPatch?.files?.length} files from sandbox git diff`
    );

    tracker.complete(diffId, {
      filesChanged: state.currentPatch?.files?.length || 0,
      files: state.currentPatch?.files?.map((f) => ({ file: f.path, score: 1.0 })) || [],
    });

    const metrics = CodeGenConfig.metrics;
    console.log(`[validateCodePatch] Running ${metrics.length} validation metrics...`);

    // Run all metrics through the engine
    const engineId = tracker.start(texts.PROGRESS_VALIDATE_AGGREGATING);
    const metricEngine = new MetricEngine(metrics);
    const metricResults = await metricEngine.run(state, config);

    console.log('[validateCodePatch] Validation results:', metricResults);

    const errorCount = metricResults.errors?.length || 0;
    const warningCount = metricResults.warnings?.length || 0;
    const scorePercent = ((metricResults.score || 0) * 100).toFixed(0);

    if (metricResults.passed) {
      tracker.complete(engineId, {
        passed: true,
        score: metricResults.score,
        errorsCount: errorCount,
        warningsCount: warningCount,
        summary: `Validation passed (score: ${scorePercent}%, ${errorCount} errors, ${warningCount} warnings)`,
      });
    } else {
      tracker.fail(engineId, {
        passed: false,
        score: metricResults.score,
        errorsCount: errorCount,
        warningsCount: warningCount,
        summary: `Validation failed (score: ${scorePercent}%, ${errorCount} errors, ${warningCount} warnings)`,
      });
    }

    return {
      validationResult: metricResults,
      timestamp: new Date(),
    };
  } catch (error) {
    console.error('[validateCodePatch] Error during validation:', error);

    writeStatus(config, 'error', `Validation error: ${error instanceof Error ? error.message : 'Unknown error'}`, StatusIcon.ERROR);

    // Return error result on failure
    const fallback: ContractValidationResult = {
      passed: false,
      score: 0,
      errors: [
        {
          code: 'LINT',
          severity: 'error',
          message: `Validation system error: ${error instanceof Error ? error.message : 'Unknown error'}`,
          fixable: false,
        },
      ],
      warnings: [],
      report: 'Validation system error',
    };

    return {
      validationResult: fallback,
      timestamp: new Date(),
    };
  }
}
