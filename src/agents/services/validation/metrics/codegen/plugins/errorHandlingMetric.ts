import { CodeChange, EnhancedMetricResult, MetricIssue, MetricPlugin } from "@/agents/services/validation/types";
import { CodingStateType } from "@/agents/graphs/coding/state";
import { categorizeIssues, getCodeContext, getMissingInputResult, getProjectSummary } from "../utils/commonUtils";
import { addErrorHandlingIssuesAndChanges, addErrorHandlingRecommendations, analyzeErrorHandling, calculateErrorHandlingHeuristicScore} from "../utils/errorHandlingUtils";
import { getLLMAnalysis } from "@/agents/services/validation/helpers/llmValidation";
import { errorHandlingConfig } from "@/agents/services/validation/configs/metricConfigs";
import type { LangGraphRunnableConfig } from '@langchain/langgraph';

const { name, stage, threshold, weight } = errorHandlingConfig;

export const errorHandlingMetric: MetricPlugin = {
    name,
    stage,
    threshold,
    weight,
    async compute(ctx: CodingStateType, config?: LangGraphRunnableConfig): Promise<EnhancedMetricResult> {
        const codeContext = await getCodeContext(ctx);
        const projectSummary = await getProjectSummary(ctx);
        const issues: MetricIssue[] = [];
        const recommendations: string[] = [];
        const codeChanges: CodeChange[] = [];

        if (!codeContext) {
            return getMissingInputResult({ metric: 'error_handling' });
        }

        // 1. Analyze error handling stats
        const stats = analyzeErrorHandling(codeContext);

        // 2. Add issues and code changes
        addErrorHandlingIssuesAndChanges(stats, issues, codeChanges);

        // 3. Calculate heuristic score
        const heuristicScore = calculateErrorHandlingHeuristicScore(stats);

        // 4. LLM analysis and combine scores
        const { finalScore, llmResponse } = await getLLMAnalysis(
            ctx,
            'validation/error-handling-score.user',
            'errorHandlingMetric',
            { projectSummary, codeContext },
            issues,
            recommendations,
            heuristicScore,
            0.7,
            config
        );

        // 5. Add recommendations
        addErrorHandlingRecommendations(stats, recommendations);

        const { errors, warnings } = categorizeIssues(issues);

        const result: EnhancedMetricResult = {
            score: parseFloat(finalScore.toFixed(2)),
            passed: finalScore >= threshold,
            errors,
            warnings,
            recommendations,
            details: {
                ...stats,
                heuristicScore,
                llmResponse
            }
        };

        console.log(`Error Handling Metric Result:`, result);

        return result;
    }
};