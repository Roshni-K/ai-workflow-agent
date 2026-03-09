import { createLLMAgent } from "@/agents/services/llm";
import { HumanMessage } from "@langchain/core/messages";
import { MetricIssue } from "../types";
import { CodingStateType } from "@/agents/graphs/coding/state";
import { loadPrompt } from "@/agents/utils/prompt-loader";
import { CODING_CONFIG } from "@/agents/config";
import { NODE_NAMES } from "@/agents/services/tracing/constants";
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { ValidationAnalysisSchema, type ValidationAnalysisOutput } from "@/agents/types/schemas";

/**
 * Generic LLM analysis for metric plugins.
 */
export async function getLLMAnalysis(
    ctx: CodingStateType,
    promptPath: string,
    metricName: string,
    promptVars: Record<string, unknown>,
    issues: MetricIssue[],
    recommendations: string[],
    heuristicScore: number,
    combineWeight: number = 0.7,
    config?: LangGraphRunnableConfig
): Promise<{ finalScore: number; llmResponse: string }> {
    let finalScore = heuristicScore;
    let llmResponse = '';
    
    try {
        console.log(`[LLMValidator] Starting LLM analysis for metric '${metricName}'...`);
        // Stringify non-string values for prompt template substitution
        const stringifiedVars: Record<string, string | boolean | undefined> = {};
        for (const [key, value] of Object.entries(promptVars)) {
            if (typeof value === 'string' || typeof value === 'boolean' || value === undefined) {
                stringifiedVars[key] = value;
            } else {
                stringifiedVars[key] = JSON.stringify(value);
            }
        }
        const prompt = await loadPrompt(promptPath, stringifiedVars);
        
        // Create agent with structured output - returns { data, usage } automatically
        const tracedAgent = createLLMAgent({
            model: CODING_CONFIG.VALIDATION.MODEL,
            temperature: CODING_CONFIG.VALIDATION.TEMPERATURE,
            structuredOutput: ValidationAnalysisSchema,
            nodeName: NODE_NAMES.VALIDATE,
            traceContext: {
                traceName: `validation-${metricName}`,
                metadata: { metricName }
            }
        });
        
        // Invoke with config to propagate trace context
        // Returns ValidationAnalysisOutput directly (tracing wrapper extracts usage internally)
        const result = await tracedAgent.invoke({
            messages: [new HumanMessage(prompt)]
        }, config) as ValidationAnalysisOutput;
        
        // Structured output gives us parsed data directly - no JSON parsing needed!
        const llmScore = result.score;
        llmResponse = JSON.stringify(result);
        
        // Extract issues and recommendations from structured output
        const llmIssues: MetricIssue[] = result.issues.map((issue: string) => ({
            type: 'error' as const,
            severity: 'minor' as const,
            category: 'llm_analysis',
            message: issue,
            suggestion: 'Address this issue as identified by semantic analysis',
            code: metricName ? `LLM_${metricName}` : 'LLM_GENERIC'
        }));
        
        issues.push(...llmIssues);
        recommendations.push(...result.recommendations);
        
        // Combine heuristic and LLM scores
        finalScore = (heuristicScore * (1 - combineWeight)) + (llmScore * combineWeight);
        
        console.log(`[LLMValidator] LLM analysis completed. Final Score: ${finalScore}, LLM Score: ${llmScore}`);
        console.log(`[LLMValidator] Extracted ${llmIssues.length} issues and ${result.recommendations.length} recommendations`);
    } catch (error) {
        console.error(`[LLMValidator] Error during LLM analysis:`, error);
        issues.push({
            type: 'warning',
            severity: 'minor',
            category: 'analysis',
            message: 'LLM analysis unavailable, using heuristic analysis only',
            suggestion: 'Check LLM service connectivity for deeper analysis'
        });
    }
    
    return { finalScore, llmResponse };
}
