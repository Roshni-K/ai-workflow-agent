import { CodeChange, EnhancedMetricResult, MetricIssue, MetricPlugin } from "@/agents/services/validation/types";
import { CodingStateType } from "@/agents/graphs/coding/state";
import { categorizeIssues, getCodeContext, getMissingInputResult, getProjectSummary } from "../utils/commonUtils";
import { checkFunctionNaming, checkClassNaming, checkTypeNaming, calculateNamingScore, addNamingRecommendations, extractTypeDefinitions } from "../utils/namingConventionUtils";
import { getLLMAnalysis } from "@/agents/services/validation/helpers/llmValidation";
import { namingConventionConfig } from "@/agents/services/validation/configs/metricConfigs";
import { extractClassDefinitions, extractFunctionDefinitions } from "@/agents/services/validation/helpers/codeExtractors";
import type { LangGraphRunnableConfig } from '@langchain/langgraph';

const { name, stage, threshold, weight } = namingConventionConfig;

export const namingConventionMetric: MetricPlugin = {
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
            return getMissingInputResult({ metric: 'naming' });
        }

        const codeContextStr = JSON.stringify(codeContext);
        // 1. Extract definitions
        const functions = extractFunctionDefinitions(codeContextStr);
        const classes = extractClassDefinitions(codeContextStr);
        const types = extractTypeDefinitions(codeContextStr);

        // 2. Check naming conventions
        let conventionViolations = 0;
        conventionViolations += checkFunctionNaming(functions, issues, codeChanges);
        conventionViolations += checkClassNaming(classes, issues, codeChanges);
        conventionViolations += checkTypeNaming(types, issues, codeChanges);

        const totalNames = functions.length + classes.length + types.length;

        // 3. Calculate heuristic score
        const heuristicScore = calculateNamingScore(totalNames, conventionViolations);

        // 4. LLM analysis and combine scores
        const projectSummary = await getProjectSummary(ctx);
        const { finalScore, llmResponse } = await getLLMAnalysis(
            ctx,
            'validation/naming-convention-score.user',
            'namingConventionMetric',
            { projectSummary, codeContext },
            issues,
            recommendations,
            heuristicScore,
            0.8,
            config
        );

        // 5. Add recommendations
        addNamingRecommendations(conventionViolations, recommendations);

        const { errors, warnings } = categorizeIssues(issues);

        const result: EnhancedMetricResult = {
            score: parseFloat(finalScore.toFixed(2)),
            passed: finalScore >= threshold,
            errors,
            warnings,
            recommendations,
            details: {
                totalNames,
                conventionViolations,
                functionsChecked: functions.length,
                classesChecked: classes.length,
                typesChecked: types.length,
                llmResponse
            }
        }

        console.log(`Code Naming Convention Metric Result:`, result);

        // 6. Return result
        return result;
    }
};