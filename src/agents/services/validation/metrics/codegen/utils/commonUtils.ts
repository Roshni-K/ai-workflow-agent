import { CodingStateType } from '@/agents/graphs/coding/state';
import type { CodeContextResult, MetricIssue, MissingInputOptions,ProjectSummaryResult, ValidationError } from '../../../types';
import { EnhancedMetricResult, FileDiffResult } from "@/agents/services/validation/types";
import { ExecutionPlan } from '@/agents/types/contracts';
import { readFileTool } from '@/agents/tools/filesystem/read';
import { getSandboxDiff } from '@/agents/utils/sandbox-utils';


export function categorizeIssues(
  issues: MetricIssue[]
): { errors: ValidationError[]; warnings: ValidationError[] } {
  const errors: ValidationError[] = [];
  const warnings: ValidationError[] = [];
  for (const issue of issues) {
    const mapped: ValidationError = {
      code: issue.code || issue.category || 'GENERIC',
      message: issue.message,
      severity:
        issue.severity === 'critical' || issue.type === 'error'
          ? 'critical'
          : issue.severity === 'major'
            ? 'error'
            : issue.severity === 'minor'
              ? 'warn'
              : 'info',
      data: {
        suggestion: issue.suggestion,
        location: issue.location,
        priority: issue.priority,
        type: issue.type,
        category: issue.category,
      },
    };
    if (issue.type === 'error' || issue.severity === 'critical' || issue.severity === 'major') {
      errors.push(mapped);
    } else if (issue.type === 'warning' || issue.severity === 'minor') {
      warnings.push(mapped);
    }
  }
  return { errors, warnings };
}


export function getMissingInputResult(opts: MissingInputOptions): EnhancedMetricResult {
  let code = opts.customCode;
  let message = opts.customMessage;
  let suggestion = opts.customSuggestion;
  let report = opts.customReport;

  switch (opts.metric) {
    case 'completeness':
      code = code || 'MISSING_INPUT';
      message = message || 'No code or plan provided for completeness analysis';
      suggestion = suggestion || 'Ensure both generated code and plan are available';
      report = report || 'Missing code or plan for completeness analysis';
      break;
    case 'documentation':
      code = code || 'MISSING_CODE';
      message = message || 'No code provided for documentation analysis';
      suggestion = suggestion || 'Ensure generated code is available';
      report = report || 'Missing code for documentation analysis';
      break;
    case 'naming':
      code = code || 'MISSING_CODE';
      message = message || 'No code provided for naming convention analysis';
      suggestion = suggestion || 'Ensure generated code is available';
      report = report || 'Missing code for naming convention analysis';
      break;
    case 'error_handling':
      code = code || 'MISSING_CODE';
      message = message || 'No code provided for error handling analysis';
      suggestion = suggestion || 'Ensure generated code is available';
      report = report || 'Missing code for error handling analysis';
      break;
    default:
      code = code || 'MISSING_CODE';
      message = message || 'No code provided for analysis';
      suggestion = suggestion || 'Ensure generated code is available';
      report = report || 'Missing code for analysis';
  }

  return {
    score: 0,
    passed: false,
    errors: [{
      code,
      message,
      severity: 'critical',
      data: {
        category: opts.metric,
        suggestion
      }
    }],
    warnings: [],
    report,
    recommendations: [suggestion],
    details: {}
  };
}


/**
 * Extract a filtered manifest from the repo, focusing only on changed files.
 */
export async function extractFilteredManifestFromRepo(
  repoPath: string,
  changedFiles: string[]
): Promise<{
  mainFiles: string[];
  testFiles: string[];
  configFiles: string[];
  documentationFiles: string[];
  relationships: Record<string, string[]>;
}> {
  const relationships: Record<string, string[]> = {};
  const mainFiles = changedFiles.filter(f => f.startsWith('src/') && !f.includes('test') && !f.endsWith('.md'));
  const testFiles = changedFiles.filter(f => f.includes('test'));
  const configFiles = changedFiles.filter(f => f.endsWith('.json') || f.endsWith('.config.js') || f.endsWith('.config.ts'));
  const documentationFiles = changedFiles.filter(f => f.endsWith('.md'));

  // Parse import relationships for changed files only using readFileTool
  await Promise.all(
    mainFiles.map(async (file) => {
      try {
        const content = await readFileTool.invoke({
          path: file,
          target: repoPath
        });

        if (content && !content.startsWith('Error:')) {
          const importRegex = /import\s+.*?from\s+['"]([^'"]+)['"]/g;
          let match;
          while ((match = importRegex.exec(content)) !== null) {
            if (!relationships[file]) relationships[file] = [];
            relationships[file].push(match[1]);
          }
        }
      } catch (e) {
        // Ignore unreadable files
        console.warn(`[extractFilteredManifestFromRepo] Could not read file ${file}:`, e);
      }
    })
  );

  return {
    mainFiles,
    testFiles,
    configFiles,
    documentationFiles,
    relationships
  };
}

/**
 * Generate a detailed plan summary as JSON for LLM validation
 */
export function getPlanSummary(plan: ExecutionPlan): ExecutionPlan {
  return plan;
}

/**
 * Parse sandbox diff output and convert to FileDiffResult format
 */
function parseSandboxDiff(sandboxDiffOutput: string): FileDiffResult[] {
  const results: FileDiffResult[] = [];
  
  if (!sandboxDiffOutput || sandboxDiffOutput.trim() === '') {
    return results;
  }
  
  // Split by file sections (each file starts with "diff --git")
  const fileSections = sandboxDiffOutput.split(/(?=diff --git)/);
  
  for (const section of fileSections) {
    if (!section.trim() || !section.includes('diff --git')) continue;
    
    // Extract file path from "diff --git a/path b/path" line
    const filePathMatch = section.match(/diff --git a\/(.+?) b\/(.+)/);
    if (!filePathMatch) continue;
    
    const filePath = filePathMatch[2]; // Use the "b/" path (new version)
    
    // Determine if it's a new file (starts with new file mode)
    const isNewFile = section.includes('new file mode');
    
    // Count added and removed lines
    let linesAdded = 0;
    let linesRemoved = 0;
    
    const lines = section.split('\n');
    for (const line of lines) {
      if (line.startsWith('+') && !line.startsWith('+++')) {
        linesAdded++;
      } else if (line.startsWith('-') && !line.startsWith('---')) {
        linesRemoved++;
      }
    }
    
    const hasChanges = linesAdded > 0 || linesRemoved > 0 || isNewFile;
    
    results.push({
      filePath,
      action: isNewFile ? 'create' : 'update',
      diff: section,
      hasChanges,
      isNewFile,
      linesAdded,
      linesRemoved
    });
  }
  
  return results;
}

/**
 * Generate enhanced code context as JSON
 */
export async function getCodeContext(ctx: CodingStateType): Promise<CodeContextResult> {
  try {
    const patch = ctx?.currentPatch;
    if (!patch?.files || !Array.isArray(patch.files)) {
      return { error: "No patch files available" };
    }

    let diffResults: FileDiffResult[] = [];

    const sandboxDiffOutput = await getSandboxDiff(ctx.sandboxDir);
    console.log(`[getCodeContextJSON] Sandbox diff output:`, sandboxDiffOutput);
    
    if (sandboxDiffOutput && sandboxDiffOutput.trim() !== '') {
      diffResults = parseSandboxDiff(sandboxDiffOutput);
      console.log(`[getCodeContextJSON] Parsed sandbox diff results:`, diffResults);
    }


    // Calculate summary statistics
    const totalFilesChanged = diffResults.filter(r => r.hasChanges).length;
    const totalLinesAdded = diffResults.reduce((sum, r) => sum + r.linesAdded, 0);
    const totalLinesRemoved = diffResults.reduce((sum, r) => sum + r.linesRemoved, 0);
    const newFiles = diffResults.filter(r => r.isNewFile).length;

    return {
      patchOverview: {
        explanation: patch.explanation || null,
        totalFiles: totalFilesChanged,
        filesChanged: totalFilesChanged,
        newFiles: newFiles,
        linesAdded: totalLinesAdded,
        linesRemoved: totalLinesRemoved
      },
      files: diffResults.map(result => ({
        path: result.filePath,
        action: result.action,
        status: result.isNewFile ? 'new' : 'modified',
        changes: {
          hasChanges: result.hasChanges,
          linesAdded: result.linesAdded,
          linesRemoved: result.linesRemoved
        },
        diff: result.diff || null,
        error: result.error || null
      }))
    };

  } catch (error) {
    console.error('[getCodeContextJSON] Error:', error);
    return { 
      error: `Failed to generate code context: ${error instanceof Error ? error.message : 'Unknown error'}` 
    };
  }
}

/**
 * Generate project summary as JSON
 */
export async function getProjectSummary(ctx: CodingStateType): Promise<ProjectSummaryResult> {
  try {
    const { urlToRepoName, resolveRepoPath } = await import('@/lib/repo-manager');

    // Extract repository from context
    const selectedRepo = ctx?.selectedRepo;
    if (!selectedRepo) {
      return { error: "No repository selected in context" };
    }

    const repoName = urlToRepoName(selectedRepo);
    if (!repoName) {
      return { error: `Invalid repository URL: ${selectedRepo}` };
    }

    const repoPath = await resolveRepoPath(repoName);
    const changedFiles = ctx?.currentPatch?.files?.map(f => f.path) || [];
    
    if (changedFiles.length === 0) {
      return { error: "No changed files to analyze" };
    }

    const manifest = await extractFilteredManifestFromRepo(repoPath, changedFiles);

    return {
      repository: {
        path: repoPath,
        changedFilesCount: changedFiles.length
      },
      fileCategories: {
        main: manifest.mainFiles,
        test: manifest.testFiles,
        config: manifest.configFiles,
        documentation: manifest.documentationFiles
      },
      dependencies: {
        relationships: manifest.relationships,
        totalImports: Object.values(manifest.relationships).flat().length
      }
    };

  } catch (error) {
    console.error('[getProjectSummaryJSON] Error:', error);
    return { 
      error: `Failed to generate project summary: ${error instanceof Error ? error.message : 'Unknown error'}` 
    };
  }
}

