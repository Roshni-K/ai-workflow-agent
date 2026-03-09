import { CodingStateType } from "@/agents/graphs/coding/state";
import { CodeChange, EnhancedMetricResult,  MetricIssue, MetricPlugin } from "@/agents/services/validation/types";
import { addMissingIssuesAndChanges, analyzeCode, calculateHeuristicScore, getMissingItems, parsePlanComponents } from "../utils/completenessUtils";
import { categorizeIssues, getCodeContext, getMissingInputResult, getPlanSummary, getProjectSummary } from "../utils/commonUtils";
import { getLLMAnalysis } from "@/agents/services/validation/helpers/llmValidation";
import { codeCompletenessConfig } from "@/agents/services/validation/configs/metricConfigs";
import type { LangGraphRunnableConfig } from '@langchain/langgraph';


const { name, threshold, weight, stage='build' } = codeCompletenessConfig;

export const codeCompletenessMetric: MetricPlugin = {
    name,
    stage,
    threshold,
    weight,
    async compute(ctx: CodingStateType, config?: LangGraphRunnableConfig): Promise<EnhancedMetricResult> {
        console.log(`[codeCompletenessMetric] Computing code completeness metric...`);
        const codeContext = await getCodeContext(ctx);
        console.log("[codeCompletenessMetric] codeContext fetched.", codeContext);
        const projectSummary = await getProjectSummary(ctx);
        console.log(`[codeCompletenessMetric] projectSummary`, projectSummary);
        const issues: MetricIssue[] = [];
        const recommendations: string[] = [];
        const codeChanges: CodeChange[] = [];


        if (!ctx.plan) {
            return getMissingInputResult({ metric: 'completeness' });
        }

        const planSummary = getPlanSummary(ctx.plan);

        console.log(`[codeCompletenessMetric] planSummary`, planSummary);

        if (!codeContext || !planSummary) {
            return getMissingInputResult({ metric: 'completeness' });
        }

        // 1. Parse plan components
        const plan = parsePlanComponents(planSummary);
        console.log(`[codeCompletenessMetric] Parsed plan components:`, plan);

        // 2. Analyze code
        const implemented = analyzeCode(codeContext);
        console.log(`[codeCompletenessMetric] Analyzed code components:`, implemented);

        // 3. Find missing items
        const missing = getMissingItems(plan, implemented);
        console.log(`[codeCompletenessMetric] Found missing items:`, missing);

        // 4. Add missing issues and code changes
        addMissingIssuesAndChanges(missing, issues, codeChanges);
        console.log(`[codeCompletenessMetric] Generated issues:`, issues);

        // 5. Calculate heuristic score
        const heuristicScore = calculateHeuristicScore(implemented.totalImplemented, plan.planFunctions.length + plan.planClasses.length + plan.planTypes.length);

        // 6. LLM analysis and combine scores
        const { finalScore, llmResponse } = await getLLMAnalysis(
            ctx,
            'validation/code-completeness.user',
            'codeCompletenessMetric',
            { planSummary, projectSummary, codeContext },
            issues,
            recommendations,
            heuristicScore,
            1.0, // Full weight to LLM for final score
            config
        );
        console.log(`[codeCompletenessMetric] LLM analysis completed. Final Score: ${finalScore}, LLM Response:`, llmResponse);

        // 7. Add recommendations
        if (finalScore < threshold) {
            recommendations.push('Review the plan and ensure all required components are implemented');
        }

        const { errors, warnings } = categorizeIssues(issues);

        const result: EnhancedMetricResult = {
            score: parseFloat(finalScore.toFixed(2)),
            passed: finalScore >= threshold && errors.length === 0,
            errors,
            warnings,
            recommendations,
            details: {
                heuristicScore,
                totalImplemented: implemented.totalImplemented,
                totalPlanned: plan.planFunctions.length + plan.planClasses.length + plan.planTypes.length,
                missingItems: [...missing.missingFunctions, ...missing.missingClasses, ...missing.missingTypes],
                llmResponse
            },
        }

        console.log(`Code Completeness Metric Result:`, result); 

        return result;
    }
};