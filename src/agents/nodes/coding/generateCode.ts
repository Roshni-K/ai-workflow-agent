/**
 * NODE: generateCode
 * Generates code changes using LLM with structured output
 * Reads existing files and generates patches (actual writes handled by applyPatch node)
 */

import type { CodingStateType } from '@/agents/graphs/coding/state';
import type { Patch } from '@/agents/types/contracts';
import { HumanMessage } from '@langchain/core/messages';
import { createLLMAgent } from '@/agents/services/llm';
import { NODE_NAMES } from '@/agents/services/tracing/constants';
import { loadPrompt } from '@/agents/utils/prompt-loader';
import {
  buildFeedbackSection,
  buildFilesSection,
  displayPatchFiles,
  createPatchFromOutput,
} from '@/agents/utils/formatting';
import { readFileTool } from '@/agents/tools/filesystem/read';
import chalk from 'chalk';
import { CodeGenerationSchema, type CodeGenerationOutput } from '@/agents/types/schemas';
import { CODING_CONFIG } from '@/agents/config';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { urlToRepoName, resolveRepoPath } from '@/lib/repo-manager';
import { ProgressTracker } from '@/agents/utils/progress-tracker';
import { StatusIcon } from '@/agents/utils/status-writer';
import * as texts from '@/lib/constants/texts';

export async function generateCodeNode(
  state: CodingStateType,
  config?: LangGraphRunnableConfig
): Promise<Partial<CodingStateType>> {
  try {
    const { plan, currentStepIndex, errorHistory, sandboxDir, selectedRepo } = state;

    if (!plan) {
      const errorMsg = 'Plan must exist before code generation';
      config?.writer?.(`❌ ${errorMsg}`);
      throw new Error(errorMsg);
    }

    const currentStep = plan.steps[currentStepIndex];
    console.log(
      chalk.bold(
        `\n⚙️  Generating code for Step ${currentStepIndex + 1}/${plan.steps.length}: ${currentStep.description}`
      )
    );

    const tracker = new ProgressTracker(
      config,
      `generate_code_${state.threadId}_${currentStepIndex}`,
      texts.PROGRESS_GENERATE_CODE_STEP(currentStepIndex + 1, plan.steps.length),
      StatusIcon.CODE
    );

    const filesToModify = currentStep.filesToModify || [];
    const filesToAdd = currentStep.filesToAdd || [];
    const filesToDelete = currentStep.filesToDelete || [];

    // Handle deletion-only steps (no files to modify or create)
    if (filesToModify.length === 0 && filesToAdd.length === 0 && filesToDelete.length > 0) {
      const patch: Patch = {
        files: filesToDelete.map((filePath) => ({
          path: filePath,
          action: 'delete' as const,
          content: null,
        })),
        diff: `Deleting ${filesToDelete.length} file(s):\n${filesToDelete.map((f) => `- ${f}`).join('\n')}`,
        explanation: `Deleting files: ${filesToDelete.join(', ')}`,
      };

      return {
        currentPatch: patch,
        iteration: (state.iteration || 0) + 1,
      };
    }

    const resolveId = tracker.start(texts.PROGRESS_GENERATE_RESOLVING_SOURCE, {
      hasSandbox: !!sandboxDir,
      repository: selectedRepo || undefined,
    });
    let readFrom: string;

    if (sandboxDir) {
      readFrom = sandboxDir;
    } else {
      if (!selectedRepo) {
        throw new Error(
          'Repository selection is required. Please select a repository from the dropdown.'
        );
      }

      const repoName = urlToRepoName(selectedRepo);
      if (!repoName) {
        throw new Error(`Invalid repository URL: ${selectedRepo}`);
      }
      readFrom = await resolveRepoPath(repoName);
    }

    tracker.complete(resolveId, { sourceDirectory: readFrom });

    console.log(chalk.yellow(`\n📖 Reading files from: ${readFrom}\n`));

    const readId = tracker.start(texts.PROGRESS_GENERATE_READING_FILES, {
      filesToModify: filesToModify.length,
      filesToAdd: filesToAdd.length,
      filesToDelete: filesToDelete.length,
    });

    const fileContents: Record<string, string> = {};
    const createFiles: Set<string> = new Set(filesToAdd);
    let readSuccessCount = 0;
    let readFailCount = 0;

    for (const filePath of filesToModify) {
      try {
        const content = await readFileTool.invoke({ path: filePath, target: readFrom });
        fileContents[filePath] = typeof content === 'string' ? content : JSON.stringify(content);
        readSuccessCount++;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.log(chalk.red(`  ✗ Failed to read ${filePath}: ${errorMessage}`));
        fileContents[filePath] = `// Error reading file: ${errorMessage}`;
        readFailCount++;
      }
    }

    for (const filePath of filesToAdd) {
      fileContents[filePath] = '';
    }

    tracker.complete(readId, {
      filesRead: readSuccessCount,
      filesFailed: readFailCount,
      totalFiles: filesToModify.length + filesToAdd.length,
    });

    const promptId = tracker.start(texts.PROGRESS_GENERATE_BUILDING_PROMPT, {
      hasErrorHistory: (errorHistory || []).length > 0,
      filesInContext: Object.keys(fileContents).length,
    });

    const systemPrompt = await loadPrompt('generate-code.system');
    const feedbackSection = buildFeedbackSection(errorHistory || []);
    const filesSection = buildFilesSection(fileContents, filesToModify, filesToAdd);

    // Build memories section from plan-level memories (only those deemed relevant during planning)
    let memoriesSection = '';
    if (plan.memoriesApplied && plan.memoriesApplied.length > 0) {
      const memoriesList = plan.memoriesApplied.map((g) => `- ${g}`).join('\n');
      memoriesSection = `## Memories (from planning phase)

The following items were identified as relevant during planning. Respect them in your implementation:
- **[guardrail]** / **[fact]** items are hard constraints — follow them strictly.
- **[pattern]** items are recommended approaches — follow unless the task requires otherwise.
- **[episodic]** / **[preference]** items are context — use as reference.

${memoriesList}`;
    }

    const codeGenPrompt = await loadPrompt('generate-code.user', {
      description: currentStep.description,
      implementationDetails:
        (currentStep.constraints as { implementationDetails?: string })?.implementationDetails ??
        '',
      memoriesSection,
      feedbackSection,
      files: filesSection,
    });

    tracker.complete(promptId);

    const llmId = tracker.start(texts.PROGRESS_GENERATE_LLM, {
      model: CODING_CONFIG.CODE_GENERATION.MODEL,
      temperature: CODING_CONFIG.CODE_GENERATION.TEMPERATURE,
      outputType: 'structured',
      stepDescription: currentStep.description,
    });

    // Code generation with structured output
    // Note: Context exploration already done by buildImplementationContext node
    const codeGenModel = createLLMAgent({
      model: CODING_CONFIG.CODE_GENERATION.MODEL,
      systemPrompt,
      temperature: CODING_CONFIG.CODE_GENERATION.TEMPERATURE,
      structuredOutput: CodeGenerationSchema,
      nodeName: NODE_NAMES.GENERATE_CODE,
    });

    let patch: Patch;
    try {
      console.log(chalk.blue(`🔄 Invoking code generation model...`));
      const rawResult = await codeGenModel.invoke(
        {
          messages: [new HumanMessage(codeGenPrompt)],
        },
        config
      );

      tracker.complete(llmId);

      console.log(chalk.cyan(`📊 Raw LLM result type: ${typeof rawResult}`));
      console.log(
        chalk.cyan(
          `📊 Raw LLM result:`,
          rawResult ? JSON.stringify(rawResult).slice(0, 300) + '...' : 'null/undefined'
        )
      );

      if (!rawResult) {
        throw new Error('LLM returned null or undefined result');
      }

      const result = rawResult as CodeGenerationOutput;

      if (!result.files || !Array.isArray(result.files)) {
        throw new Error(
          `Invalid result structure. Expected files array, got: ${typeof result.files}`
        );
      }

      console.log(chalk.green(`✅ Code generation complete: ${result.files.length} file(s)\n`));

      tracker.addCompleted(texts.PROGRESS_GENERATE_CREATING_PATCH, {
        filesGenerated: result.files.length,
        summary: result.summary?.substring(0, 100),
      });

      patch = createPatchFromOutput(result.files, createFiles, filesToDelete, result.summary);
      displayPatchFiles(patch.files);
    } catch (error) {
      tracker.fail(llmId, {
        error: error instanceof Error ? error.message : String(error),
      });
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.log(chalk.red(`⚠️  Code generation failed: ${errorMessage}`));

      // Send error message to frontend via stream
      config?.writer?.(`❌ Code generation failed: ${errorMessage}`);

      patch = {
        files: [],
        diff: '',
        explanation: `Structured output error: ${errorMessage}`,
      };
    }

    return {
      currentPatch: patch,
      iteration: (state.iteration || 0) + 1,
    };
  } catch (error) {
    // Catch any unhandled errors to prevent stream from stopping
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(chalk.red(`❌ [generateCodeNode] Unhandled error: ${errorMessage}`));
    config?.writer?.(`❌ Code generation error: ${errorMessage}`);

    // Return minimal state to allow graph to continue
    return {
      currentPatch: {
        files: [],
        diff: '',
        explanation: `Error: ${errorMessage}`,
      },
      iteration: (state.iteration || 0) + 1,
    };
  }
}
