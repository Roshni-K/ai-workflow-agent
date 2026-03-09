import { CodingStateType } from "@/agents/graphs/coding/state";
import { CodeChange, EnhancedMetricResult, MetricIssue, MetricPlugin } from "@/agents/services/validation/types";
import { categorizeIssues, getCodeContext, getMissingInputResult, getProjectSummary } from "../utils/commonUtils";
import { addDocumentationIssuesAndChanges, calculateDocumentationHeuristicScore, findUndocumentedItems, getDocumentationStats } from "../utils/documentationUtils";
import { getLLMAnalysis } from "@/agents/services/validation/helpers/llmValidation";
import { documentationConfig } from "@/agents/services/validation/configs/metricConfigs";
import type { LangGraphRunnableConfig } from '@langchain/langgraph';


const { name, stage, threshold, weight } = documentationConfig;

export const documentationMetric: MetricPlugin = {
    name,
    stage,
    threshold,
    weight,
    async compute(ctx: CodingStateType, config?: LangGraphRunnableConfig): Promise<EnhancedMetricResult> {
        const codeContext = await getCodeContext(ctx);
        const issues: MetricIssue[] = [];
        const recommendations: string[] = [];
        const codeChanges: CodeChange[] = [];

        if (!codeContext) {
            return getMissingInputResult({ metric: 'documentation' });
        }

        // 1. Gather stats
        const { functions, classes, jsdocComments, inlineComments, totalDefinitions } = getDocumentationStats(codeContext);

        // 2. Find undocumented items
        const { undocumentedFunctions, undocumentedClasses } = findUndocumentedItems(functions, classes, codeContext);

        // 3. Add issues and code changes
        addDocumentationIssuesAndChanges(undocumentedFunctions, undocumentedClasses, issues, codeChanges);

        // 4. Heuristic score
        const heuristicScore = calculateDocumentationHeuristicScore(jsdocComments.length, inlineComments.length, totalDefinitions);

        // 5. LLM analysis and combine scores
        const projectSummary = await getProjectSummary(ctx);
        const { finalScore, llmResponse } = await getLLMAnalysis(
            ctx,
            'validation/documentation-score.user',
            'documentationMetric',
            { projectSummary, codeContext },
            issues,
            recommendations,
            heuristicScore,
            0.8,
            config
        );

        // 6. Fallback recommendations
        if (undocumentedFunctions.length > 0) {
            recommendations.push(`Add JSDoc comments for ${undocumentedFunctions.length} undocumented functions`);
        }
        if (undocumentedClasses.length > 0) {
            recommendations.push(`Add JSDoc comments for ${undocumentedClasses.length} undocumented classes`);
        }

        // 7. General recommendations
        const documentationCoverage = totalDefinitions > 0
            ? (totalDefinitions - undocumentedFunctions.length - undocumentedClasses.length) / totalDefinitions
            : 1;
        if (documentationCoverage < threshold) {
            recommendations.push('Aim for at least 80% documentation coverage of functions and classes');
        }
        if (jsdocComments.length === 0 && totalDefinitions > 0) {
            recommendations.push('Consider using JSDoc format for better documentation structure');
        }

        const { errors, warnings } = categorizeIssues(issues);

        const result: EnhancedMetricResult = {
            score: parseFloat(finalScore.toFixed(2)),
            passed: finalScore >= threshold && undocumentedFunctions.length + undocumentedClasses.length < totalDefinitions * 0.3,
            errors,
            warnings,
            recommendations,
            details: {
                jsdocCount: jsdocComments.length,
                inlineCommentCount: inlineComments.length,
                undocumentedFunctions: undocumentedFunctions.map(f => f.name),
                undocumentedClasses: undocumentedClasses.map(c => c.name),
                documentationCoverage,
                llmResponse
            }
        }

        console.log(`Documentation Metric Result:`, result);

        return result;
    }
};