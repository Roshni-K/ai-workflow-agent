import { extractFunctionDefinitions, extractClassDefinitions} from "@/agents/services/validation/helpers/codeExtractors";
import { CodeChange, MetricIssue } from "@/agents/services/validation/types";


// --- Helper Functions ---
export function getDocumentationStats(codeContext: object): {
    functions: Array<{ name: string; async: boolean; exported: boolean }>;
    classes: Array<{ name: string; exported: boolean; extends?: string }>;
    jsdocComments: string[];
    inlineComments: string[];
    totalDefinitions: number;
} {
    const codeContextStr = JSON.stringify(codeContext);
    const functions = extractFunctionDefinitions(codeContextStr);
    const classes = extractClassDefinitions(codeContextStr);
    const jsdocComments = (codeContextStr.match(/\/\*\*[\s\S]*?\*\//g) || []);
    const inlineComments = (codeContextStr.match(/\/\/.*$/gm) || []);
    const totalDefinitions = functions.length + classes.length;
    return { functions, classes, jsdocComments, inlineComments, totalDefinitions };
}

export function findUndocumentedItems(
    functions: Array<{ name: string; async: boolean; exported: boolean }>,
    classes: Array<{ name: string; exported: boolean; extends?: string }>,
    codeContext: object
): {
    undocumentedFunctions: Array<{ name: string; async: boolean; exported: boolean }>;
    undocumentedClasses: Array<{ name: string; exported: boolean; extends?: string }>;
} {
    const codeContextStr = JSON.stringify(codeContext);
    const undocumentedFunctions = functions.filter((func: { name: string; }) => !hasDocumentation(codeContextStr, func.name));
    const undocumentedClasses = classes.filter((cls: { name: string; }) => !hasDocumentation(codeContextStr, cls.name));
    return { undocumentedFunctions, undocumentedClasses };
}

export function addDocumentationIssuesAndChanges(
    undocumentedFunctions: Array<{ name: string, async: boolean, exported: boolean }>,
    undocumentedClasses: Array<{ name: string, exported: boolean, extends?: string }>,
    issues: MetricIssue[],
    codeChanges: CodeChange[]
): void {
    undocumentedFunctions.forEach((func) => {
        issues.push({
            type: 'warning',
            severity: 'minor',
            category: 'documentation',
            message: `Function '${func.name}' lacks documentation`,
            suggestion: `Add JSDoc comment explaining what '${func.name}' does, its parameters, and return value`,
            code: 'UNDOCUMENTED_FUNCTION',
            priority: 5,
            location: { function: func.name }
        });
        codeChanges.push({
            type: 'add',
            target: func.name,
            description: `Add JSDoc documentation for function '${func.name}'`,
            example: `/**\n * Description of what ${func.name} does\n * @param paramName Description of parameter\n * @returns Description of return value\n */\nfunction ${func.name}() { ... }`
        });
    });

    undocumentedClasses.forEach((cls) => {
        issues.push({
            type: 'warning',
            severity: 'minor',
            category: 'documentation',
            message: `Class '${cls.name}' lacks documentation`,
            suggestion: `Add JSDoc comment explaining the purpose and usage of '${cls.name}'`,
            code: 'UNDOCUMENTED_CLASS',
            priority: 6,
            location: { function: cls.name }
        });
        codeChanges.push({
            type: 'add',
            target: cls.name,
            description: `Add JSDoc documentation for class '${cls.name}'`,
            example: `/**\n * Description of what ${cls.name} represents and its purpose\n * @example\n * const instance = new ${cls.name}();\n */\nclass ${cls.name} { ... }`
        });
    });
}

export function calculateDocumentationHeuristicScore(jsdocCount: number, inlineCount: number, totalDefinitions: number): number {
    if (totalDefinitions === 0) return (jsdocCount + inlineCount > 0 ? 1 : 0);
    return Math.min(1, ((jsdocCount + inlineCount) / totalDefinitions) + (jsdocCount * 0.5));
}


function hasDocumentation(code: string, itemName: string): boolean {
  // Look for JSDoc comment before the item
  const itemRegex = new RegExp(`/\\*\\*[\\s\\S]*?\\*/\\s*(?:export\\s+)?(?:function|class|interface|type)\\s+${itemName}`, 'i');
  return itemRegex.test(code);
}