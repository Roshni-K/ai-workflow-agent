import { extractAllDetailed } from "@/agents/services/validation/helpers/codeExtractors";
import { MetricIssue, CodeChange, PlanComponents} from "@/agents/services/validation/types";
import { ExecutionPlan } from "@/components/interrupt-prompt";


// TODO: Add more stuctured Plan Prompt for better parsing logic
export function parsePlanComponents(plan: ExecutionPlan): PlanComponents {
    // Handle error case
    if ('error' in plan) {
        return {
            planFunctions: [],
            planClasses: [],
            planTypes: []
        };
    }

    // Aggregate all objectives, descriptions, and constraints from all steps
    const allText = plan.steps
        .map(
            step =>
                `${step.objective || ''} ${step.description || ''} ${step.constraints?.implementationDetails || ''}`
        )
        .join(' ');

    const planFunctions = [
        ...allText.matchAll(/(?:create|add|implement|define|build)\s+(?:a\s+)?(?:new\s+)?function\s+(?:called\s+|named\s+)?(\w+)/gi),
        ...allText.matchAll(/(?:function\s+)(\w+)(?:\s+(?:should|will|must))/gi),
        ...allText.matchAll(/(?:implement|create|add)\s+(?:the\s+)?(\w+)\s+function/gi)
    ];

    const planClasses = [
        ...allText.matchAll(/(?:create|add|implement|define|build)\s+(?:a\s+)?(?:new\s+)?(?:class|component)\s+(?:called\s+|named\s+)?(\w+)/gi),
        ...allText.matchAll(/(?:class|component)\s+(\w+)(?:\s+(?:should|will|must))/gi),
        ...allText.matchAll(/(?:implement|create|add)\s+(?:the\s+)?(\w+)\s+(?:class|component)/gi)
    ];

    const planTypes = [
        ...allText.matchAll(/(?:create|add|implement|define|build)\s+(?:a\s+)?(?:new\s+)?(?:interface|type)\s+(?:called\s+|named\s+)?(\w+)/gi),
        ...allText.matchAll(/(?:interface|type)\s+(\w+)(?:\s+(?:should|will|must))/gi),
        ...allText.matchAll(/(?:implement|create|add)\s+(?:the\s+)?(\w+)\s+(?:interface|type)/gi)
    ];

    return {
        planFunctions,
        planClasses,
        planTypes
    };
}

export function analyzeCode(codeContext: object): {
    functions: Array<{ name: string }>;
    classes: Array<{ name: string }>;
    types: Array<{ name: string }>;
    totalImplemented: number;
} {
    const codeContextStr = JSON.stringify(codeContext);
    const codeAnalysis = extractAllDetailed(codeContextStr);
    return {
        functions: codeAnalysis.functions,
        classes: codeAnalysis.classes,
        types: codeAnalysis.types,
        totalImplemented: codeAnalysis.functions.length + codeAnalysis.classes.length + codeAnalysis.types.length
    };
}

// Helper functions for enhanced analysis
function findMissingItems(planned: RegExpMatchArray[], implemented: Array<{ name: string }>, type: string): Array<{ name: string; type: string }> {
    const implementedNames = new Set(implemented.map(item => item.name));
    return planned.map(match => match[1])
        .filter(name => !implementedNames.has(name))
        .map(name => ({ name, type }));
}


export function getMissingItems(
    plan: PlanComponents,
    implemented: { functions: Array<{ name: string }>; classes: Array<{ name: string }>; types: Array<{ name: string }> }
): { missingFunctions: Array<{ name: string; type: string }>; missingClasses: Array<{ name: string; type: string }>; missingTypes: Array<{ name: string; type: string }> } {
    return {
        missingFunctions: findMissingItems(plan.planFunctions, implemented.functions, 'function'),
        missingClasses: findMissingItems(plan.planClasses, implemented.classes, 'class'),
        missingTypes: findMissingItems(plan.planTypes, implemented.types, 'type')
    };
}

export function addMissingIssuesAndChanges(
    missing: {
        missingFunctions: Array<{ name: string; type: string }>;
        missingClasses: Array<{ name: string; type: string }>;
        missingTypes: Array<{ name: string; type: string }>;
    },
    issues: MetricIssue[],
    codeChanges: CodeChange[]
): void {
    [...missing.missingFunctions, ...missing.missingClasses, ...missing.missingTypes].forEach(missingItem => {
        issues.push({
            type: 'error',
            severity: 'major',
            category: 'completeness',
            message: `Missing ${missingItem.type}: ${missingItem.name}`,
            suggestion: `Implement the ${missingItem.type} '${missingItem.name}' as specified in the plan`,
            code: `MISSING_${missingItem.type.toUpperCase()}`,
            priority: 9
        });
        codeChanges.push({
            type: 'add',
            target: missingItem.name,
            description: `Add missing ${missingItem.type} '${missingItem.name}'`,
            example: missingItem.type === 'function'
                ? `function ${missingItem.name}() {\n  // Implementation needed\n}`
                : missingItem.type === 'class'
                    ? `class ${missingItem.name} {\n  // Implementation needed\n}`
                    : `interface ${missingItem.name} {\n  // Definition needed\n}`
        });
    });
}


export function calculateHeuristicScore(totalImplemented: number, totalPlanned: number): number {
    if (totalPlanned === 0) return totalImplemented > 0 ? 1 : 0.5;
    return Math.min(1, totalImplemented / totalPlanned);
}

