import type { MetricPlugin, EnhancedMetricResult, ValidationError } from '../../../types';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { CodingStateType } from '@/agents/graphs/coding/state';
import { codeHealthCheckConfig } from '@/agents/services/validation/configs/metricConfigs';
import { installSandboxDependencies, runSandboxBuild, runSandboxLint} from '@/agents/utils/sandbox-utils';
import stripAnsi from 'strip-ansi';
import { flushLangfuse } from '@/agents/services/tracing';
import { ProgressTracker } from '@/agents/utils/progress-tracker';
import { StatusIcon } from '@/agents/utils/status-writer';
import * as texts from '@/lib/constants/texts';

const { name, stage, threshold, weight } = codeHealthCheckConfig;

/**
 * Parse lint/build output to extract meaningful errors and warnings with source identification
 */
function parseSandboxOutput(errors: string, success: boolean, source: 'lint' | 'build' | 'test'): {
  errorMessages: ValidationError[];
  warningMessages: ValidationError[];
  summary: string;
} {
  // Strip ANSI color codes from the error string
  const allText = stripAnsi(errors.trim());
  const errorMessages: ValidationError[] = [];
  const warningMessages: ValidationError[] = [];

  // Parse TypeScript/Astro check errors (build failures)
  const tsErrorRegex = /(.+?):\s*(\d+):(\d+)\s*-\s*error\s*(.+?):\s*(.+)/gi;
  let match;

  while ((match = tsErrorRegex.exec(allText)) !== null) {
    const [, filePath, line, column, errorCode, message] = match;
    errorMessages.push({
      code: errorCode.trim() || 'TS_ERROR',
      message: `[${source.toUpperCase()}] ${filePath.trim()}:${line}:${column} - ${message.trim()}`,
      severity: 'error',
      data: {
        filePath: filePath.trim(),
        line: parseInt(line),
        column: parseInt(column),
        source: `${source}-typescript-check`,
        metric: source
      }
    });
  }

  // --- ESLint error parsing ---
  const lines = allText.split('\n');
  let currentFile = '';
  for (let i = 0; i < lines.length; i++) {
    // Detect file path line
    const fileMatch = lines[i].match(/^([^\s].+\.(js|ts|jsx|tsx|astro))$/);
    if (fileMatch) {
      currentFile = fileMatch[1];
      continue;
    }
    // Detect error/warning lines
    const lintMatch = lines[i].match(/^\s*(\d+):(\d+)\s+(error|warning)\s+(.+?)\s+([^\s]+)$/);
    if (lintMatch && currentFile) {
      const [, line, column, severity, message, rule] = lintMatch;
      const sev = severity === 'error' ? 'error' : 'warn';
      const obj: ValidationError = {
        code: rule,
        message: `[${source.toUpperCase()}] ${currentFile}:${line}:${column} - ${message}`,
        severity: sev as 'error' | 'warn',
        data: {
          filePath: currentFile,
          line: parseInt(line),
          column: parseInt(column),
          source: `${source}-eslint`,
          metric: source
        }
      };
      if (sev === 'error') errorMessages.push(obj);
      else warningMessages.push(obj);
    }
  }

  // Parse npm warnings
  const npmWarnRegex = /npm warn (.+)/gi;
  while ((match = npmWarnRegex.exec(allText)) !== null) {
    warningMessages.push({
      code: 'NPM_WARN',
      message: `[${source.toUpperCase()}] ${match[1].trim()}`,
      severity: 'warn',
      data: {
        source: `${source}-npm`,
        metric: source
      }
    });
  }

  // Parse ESLint results summary
  const eslintSummaryRegex = /Result \(\d+ files\):\s*\n-\s*(\d+)\s*error[s]?\s*\n-\s*(\d+)\s*warning[s]?\s*\n-\s*(\d+)\s*hint[s]?/i;
  const summaryMatch = eslintSummaryRegex.exec(allText);

  let summary = '';
  if (summaryMatch) {
    const [, errorCount, warningCount, hintCount] = summaryMatch;
    summary = `${errorCount} errors, ${warningCount} warnings, ${hintCount} hints`;
  } else if (success) {
    summary = 'No issues found';
  } else {
    summary = 'Command failed';
  }

  return { errorMessages, warningMessages, summary };
}

/**
 * Enterprise-grade lint validation metric leveraging centralized LintManager
 *
 * Key benefits:
 * - Uses singleton LintManager for consistent configuration
 * - Leverages hardcoded ESLint rules for reliability
 * - Supports JS/TS/Astro files with automatic content extraction
 * - Provides comprehensive error reporting with precise location data
 * - Optimized for performance with batch processing
 */
export const CodeHealthCheckMetric: MetricPlugin = {
  name,
  stage,
  threshold,
  weight,

  async compute(
    context: CodingStateType,
    config?: LangGraphRunnableConfig
  ): Promise<EnhancedMetricResult> {
    const patches = context.currentPatch?.files || [];

    // Early return for empty patch sets
    if (patches.length === 0) {
      return {
        score: 1.0,
        passed: true,
        errors: [],
        warnings: [],
        report: 'No files provided for lint validation',
        details: {
          totalFiles: 0,
          totalErrors: 0,
          totalWarnings: 0,
          supportedFiles: 0,
          skippedFiles: 0,
        },
      };
    }

    // Use sandbox-based linting if sandbox is available
    if (context.sandboxDir) {
      try {
        console.log('[LintMetric] Using sandbox-based validation');

        const tracker = new ProgressTracker(
          config,
          `health_check_${Date.now()}`,
          texts.PROGRESS_HEALTH_CHECK,
          StatusIcon.BUILD
        );

        // Get repository URL for validation config
        const repoUrl = context.selectedRepo;

        // Install dependencies first
        const installId = tracker.start(texts.PROGRESS_HEALTH_INSTALLING_DEPS);
        const installResult = await installSandboxDependencies(context.sandboxDir, config);

        if (installResult.success) {
          tracker.complete(installId, { status: 'success' });

          // Run lint command
          console.log('[LintMetric] Running lint command...');
          const lintId = tracker.start(texts.PROGRESS_HEALTH_RUNNING_LINT);
          const lintResult = await runSandboxLint(context.sandboxDir, repoUrl, config);

          console.log('[LintMetric] Lint Results:', lintResult);

          // Parse both results with source identification
          const lintParsed = parseSandboxOutput(lintResult.errors, lintResult.success, 'lint');

          console.log('[LintMetric] Lint Parsed Results:', lintParsed);

          if (lintResult.success) {
            tracker.complete(lintId, { status: 'passed', summary: lintParsed.summary });
          } else {
            tracker.fail(lintId, { status: 'failed', summary: lintParsed.summary, errorCount: lintParsed.errorMessages.length });
          }

          // Run build command to catch type errors
          console.log('[LintMetric] Running build command...');
          const buildId = tracker.start(texts.PROGRESS_HEALTH_RUNNING_BUILD);
          const buildResult = await runSandboxBuild(context.sandboxDir, repoUrl, config);
          console.log('[LintMetric] Build Results:', buildResult);

          const buildParsed = parseSandboxOutput(buildResult.errors, buildResult.success, 'build');
          console.log('[LintMetric] Build Parsed Results:', buildParsed);

          if (buildResult.success) {
            tracker.complete(buildId, { status: 'passed', summary: buildParsed.summary });
          } else {
            tracker.fail(buildId, { status: 'failed', summary: buildParsed.summary, errorCount: buildParsed.errorMessages.length });
          }

          // Run unit tests to catch test-related issues
          // Uncomment when Codegen Node supports unit tests generation
          // console.log('[LintMetric] Running unit tests...');
          // const unitTestResult = await runSandboxTest(context.sandboxDir);

          // console.log('[LintMetric] Unit Test Results:', unitTestResult);

          // const testParsed = parseSandboxOutput(unitTestResult.errors, unitTestResult.success, 'test');

          // console.log('[LintMetric] Unit Test Parsed Results:', testParsed);

          // Only treat as errors if the specific command failed
          const lintErrors = lintResult.success ? [] : (
            lintParsed.errorMessages.length > 0
              ? lintParsed.errorMessages
              : [{
                  code: 'LINT_COMMAND_FAILED',
                  message: '[LINT] Lint command failed with no specific errors',
                  severity: 'error' as const,
                  data: { source: 'lint-generic', metric: 'lint' }
                }]
          );

          const buildErrors = buildResult.success ? [] : (
            buildParsed.errorMessages.length > 0
              ? buildParsed.errorMessages
              : [{
                  code: 'BUILD_COMMAND_FAILED',
                  message: '[BUILD] Build command failed with no specific errors',
                  severity: 'error' as const,
                  data: { source: 'build-generic', metric: 'build' }
                }]
          );

          // const testErrors = unitTestResult.success ? [] : (
          //   testParsed.errorMessages.length > 0
          //     ? testParsed.errorMessages
          //     : [{
          //         code: 'TEST_COMMAND_FAILED',
          //         message: '[TEST] Test command failed with no specific errors',
          //         severity: 'error' as const,
          //         data: { source: 'test-generic', metric: 'test' }
          //       }]
          // );

          // Move errors to warnings if their respective commands passed
          const lintWarnings = lintResult.success
            ? [...lintParsed.warningMessages, ...lintParsed.errorMessages]
            : lintParsed.warningMessages;
          const buildWarnings = buildResult.success
            ? [...buildParsed.warningMessages, ...buildParsed.errorMessages]
            : buildParsed.warningMessages;
          // const testWarnings = unitTestResult.success
          //   ? [...testParsed.warningMessages, ...testParsed.errorMessages]
          //   : testParsed.warningMessages;

          // Combine final errors and warnings
          const allErrors = [...lintErrors, ...buildErrors,
            // ...testErrors
          ];
          const allWarnings = [...lintWarnings, ...buildWarnings,
            // ...testWarnings
          ];

          // Simple scoring: all three must pass for full score
          const passed = lintResult.success && buildResult.success
           // && unitTestResult.success;
          const score = passed ? 1.0 : 0;

          const result = {
            score,
            passed,
            errors: allErrors,
            warnings: allWarnings,
            report: `Sandbox validation - Lint: ${lintParsed.summary}, Build: ${buildParsed.summary}`,
            details: {
              totalFiles: patches.length,
              totalErrors: allErrors.length,
              totalWarnings: allWarnings.length,
              supportedFiles: patches.length,
              skippedFiles: 0,
              score,
              threshold,
              lintSuccess: lintResult.success,
              buildSuccess: buildResult.success,
              // testSuccess: unitTestResult.success,
              lintSummary: lintParsed.summary,
              buildSummary: buildParsed.summary,
              // testSummary: testParsed.summary,
              configurationSource: 'Sandbox npm commands',
              // Add breakdown by metric source - actual errors only
              lintErrors: lintErrors.length,
              lintWarnings: lintWarnings.length,
              buildErrors: buildErrors.length,
              buildWarnings: buildWarnings.length,
              // testErrors: testErrors.length,
              // testWarnings: testWarnings.length,
            },
          };

          // Flush traces
          await flushLangfuse();

          return result;
        } else {
          tracker.fail(installId, { status: 'failed' });

          return {
            score: 0,
            passed: false,
            errors: [{
              code: 'INSTALL_FAILED',
              message: `[SANDBOX] Dependency installation failed: ${installResult.errors || 'Unknown install error'}`,
              severity: 'error',
              data: {
                source: 'install',
                metric: 'install',
              },
            }],
            warnings: [],
            report: 'Sandbox dependency installation failed',
            details: {
              totalFiles: patches.length,
              totalErrors: 1,
              totalWarnings: 0,
              supportedFiles: 0,
              skippedFiles: patches.length,
              score: 0,
              threshold,
              configurationSource: 'Install failure',
            },
          };
        }

        // Install failed — return explicit error instead of falling through to NO_SANDBOX
        console.warn('[LintMetric] Sandbox dependency installation failed:', installResult.errors);
        return {
          score: 0,
          passed: false,
          errors: [{
            code: 'INSTALL_FAILED',
            message: `[SANDBOX] Dependency installation failed: ${installResult.errors || 'unknown error'}`,
            severity: 'error' as const,
            data: { source: 'install', metric: 'install' },
          }],
          warnings: [],
          report: `Sandbox dependency installation failed: ${installResult.errors || 'unknown error'}`,
          details: {
            totalFiles: patches.length,
            totalErrors: 1,
            totalWarnings: 0,
            supportedFiles: 0,
            skippedFiles: patches.length,
            score: 0,
            threshold,
            configurationSource: 'Install failed',
          },
        };
      } catch (error) {
        console.warn('[LintMetric] Sandbox validation failed:', error);
        const errorMessage = typeof error === 'object' && error !== null && 'message' in error ? (error as { message: string }).message : 'Unknown error';

        // Flush traces
        await flushLangfuse();

        return {
          score: 0,
          passed: false,
          errors: [{
            code: 'SANDBOX_ERROR',
            message: `[SANDBOX] Sandbox validation failed: ${errorMessage}`,
            severity: 'error',
            data: {
              source: 'sandbox-error',
              metric: 'sandbox',
              error: error?.toString()
            },
          }],
          warnings: [],
          report: 'Sandbox validation failed with error',
          details: {
            totalFiles: patches.length,
            totalErrors: 1,
            totalWarnings: 0,
            supportedFiles: 0,
            skippedFiles: patches.length,
            score: 0,
            threshold,
            configurationSource: 'Error fallback',
          },
        };
      }
    }

    // Default fallback
    const fallbackResult = {
      score: 0,
      passed: false,
      errors: [],
      warnings: [{
        code: 'NO_SANDBOX',
        message: '[FALLBACK] No sandbox available for validation',
        severity: 'warn' as const,
        data: {
          source: 'fallback',
          metric: 'fallback'
        },
      }],
      report: 'No sandbox available for lint validation',
      details: {
        totalFiles: patches.length,
        totalErrors: 0,
        totalWarnings: 1,
        supportedFiles: 0,
        skippedFiles: patches.length,
        score: 0.5,
        threshold,
        configurationSource: 'No sandbox fallback',
      },
    };

    // Flush traces
    await flushLangfuse();

    return fallbackResult;
  },
};
