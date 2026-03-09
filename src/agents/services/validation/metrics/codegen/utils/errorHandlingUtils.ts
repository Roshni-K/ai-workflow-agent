import { extractFunctionDefinitions } from "@/agents/services/validation/helpers/codeExtractors";
import { MetricIssue, CodeChange } from "@/agents/services/validation/types";

// --- Helper Functions ---
export function analyzeErrorHandling(codeContext: object): {
    tryBlocks: number;
    catchBlocks: number;
    throwStatements: number;
    errorChecks: number;
    asyncFunctions: number;
} {
    const codeContextStr = JSON.stringify(codeContext);
    const tryBlocks = (codeContextStr.match(/try\s*{/g) || []).length;
    const catchBlocks = (codeContextStr.match(/catch\s*\(/g) || []).length;
    const throwStatements = (codeContextStr.match(/throw\s+/g) || []).length;
    const errorChecks = (codeContextStr.match(/if\s*\([^)]*error[^)]*\)/gi) || []).length;
    const asyncFunctions = extractFunctionDefinitions(codeContextStr).filter(f => f.async).length;
    return { tryBlocks, catchBlocks, throwStatements, errorChecks, asyncFunctions };
}

export function addErrorHandlingIssuesAndChanges(
    stats: ReturnType<typeof analyzeErrorHandling>,
    issues: MetricIssue[],
    codeChanges: CodeChange[]
): void {
    if (stats.asyncFunctions > 0 && stats.tryBlocks === 0) {
        issues.push({
            type: 'warning',
            severity: 'major',
            category: 'error_handling',
            message: `Found ${stats.asyncFunctions} async functions but no try-catch blocks`,
            suggestion: 'Wrap async operations in try-catch blocks to handle potential errors',
            priority: 8
        });
        codeChanges.push({
            type: 'modify',
            target: 'async functions',
            description: 'Add try-catch blocks around async operations',
            example: 'try {\n  const result = await asyncOperation();\n  return result;\n} catch (error) {\n  console.error("Operation failed:", error);\n  throw error;\n}'
        });
    }
    if (stats.throwStatements === 0 && (stats.tryBlocks > 0 || stats.catchBlocks > 0)) {
        issues.push({
            type: 'info',
            severity: 'minor',
            category: 'error_handling',
            message: 'Error handling present but no custom error throwing detected',
            suggestion: 'Consider throwing custom errors with meaningful messages for better error debugging'
        });
    }
}

export function calculateErrorHandlingHeuristicScore(stats: ReturnType<typeof analyzeErrorHandling>): number {
    let score = 0;
    if (stats.tryBlocks > 0) score += 0.3;
    if (stats.catchBlocks > 0) score += 0.3;
    if (stats.throwStatements > 0) score += 0.2;
    if (stats.errorChecks > 0) score += 0.2;
    if (stats.asyncFunctions > 0 && stats.tryBlocks >= stats.asyncFunctions) score += 0.2;
    return Math.min(1, score);
}

export function addErrorHandlingRecommendations(stats: ReturnType<typeof analyzeErrorHandling>, recommendations: string[]): void {
    if (stats.tryBlocks === 0 && stats.asyncFunctions > 0) {
        recommendations.push('Wrap async operations in try-catch blocks');
    }
    if (stats.throwStatements === 0) {
        recommendations.push('Consider throwing custom errors with descriptive messages');
    }
}

