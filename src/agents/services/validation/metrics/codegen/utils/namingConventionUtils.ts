import { MetricIssue, CodeChange } from "@/agents/services/validation/types";

export function checkFunctionNaming(functions: { name: string }[], issues: MetricIssue[], codeChanges: CodeChange[]): number {
    let violations = 0;
    for (const func of functions) {
        if (!/^[a-z][a-zA-Z0-9]*$/.test(func.name)) {
            violations++;
            issues.push({
                type: 'warning',
                severity: 'minor',
                category: 'naming',
                message: `Function '${func.name}' doesn't follow camelCase convention`,
                suggestion: `Rename function to use camelCase (e.g., '${func.name.charAt(0).toLowerCase() + func.name.slice(1).replace(/[^a-zA-Z0-9]/g, '')}')`
            });
            codeChanges.push({
                type: 'rename',
                target: func.name,
                description: `Rename function '${func.name}' to follow camelCase convention`
            });
        }
    }
    return violations;
}

export function checkClassNaming(classes: Array<{ name: string; exported: boolean; extends?: string }>, issues: MetricIssue[], codeChanges: CodeChange[]): number {
    let violations = 0;
    for (const cls of classes) {
        if (!/^[A-Z][a-zA-Z0-9]*$/.test(cls.name)) {
            violations++;
            issues.push({
                type: 'warning',
                severity: 'minor',
                category: 'naming',
                message: `Class '${cls.name}' doesn't follow PascalCase convention`,
                suggestion: `Rename class to use PascalCase (e.g., '${cls.name.charAt(0).toUpperCase() + cls.name.slice(1).replace(/[^a-zA-Z0-9]/g, '')}')`
            });
            codeChanges.push({
                type: 'rename',
                target: cls.name,
                description: `Rename class '${cls.name}' to follow PascalCase convention`
            });
        }
    }
    return violations;
}

export function checkTypeNaming(
    types: Array<{ name: string; type: 'interface' | 'type' | 'enum'; exported: boolean }>,
    issues: MetricIssue[],
    codeChanges: CodeChange[]
): number {
    let violations = 0;
    for (const type of types) {
        if (!/^[A-Z][a-zA-Z0-9]*$/.test(type.name)) {
            violations++;
            issues.push({
                type: 'warning',
                severity: 'minor',
                category: 'naming',
                message: `Type '${type.name}' doesn't follow PascalCase convention`,
                suggestion: `Rename type to use PascalCase (e.g., '${type.name.charAt(0).toUpperCase() + type.name.slice(1).replace(/[^a-zA-Z0-9]/g, '')}')`
            });
            codeChanges.push({
                type: 'rename',
                target: type.name,
                description: `Rename type '${type.name}' to follow PascalCase convention`
            });
        }
    }
    return violations;
}

export function calculateNamingScore(totalNames: number, conventionViolations: number): number {
    return totalNames === 0 ? 1 : Math.max(0, 1 - (conventionViolations / totalNames));
}

export function addNamingRecommendations(conventionViolations: number, recommendations: string[]): void {
    if (conventionViolations > 0) {
        recommendations.push(`Fix ${conventionViolations} naming convention violations`);
        recommendations.push('Use camelCase for functions and variables, PascalCase for classes and types');
    }
}


/**
 * Extract type definitions from TypeScript code
 */
export function extractTypeDefinitions(code: string): Array<{ name: string, type: 'interface' | 'type' | 'enum', exported: boolean }> {
  const patterns = [
    { regex: /(?:export\s+)?interface\s+([A-Za-z_$][A-Za-z0-9_$]*)/g, type: 'interface' as const },
    { regex: /(?:export\s+)?type\s+([A-Za-z_$][A-Za-z0-9_$]*)/g, type: 'type' as const },
    { regex: /(?:export\s+)?enum\s+([A-Za-z_$][A-Za-z0-9_$]*)/g, type: 'enum' as const }
  ];

  const types: Array<{ name: string, type: 'interface' | 'type' | 'enum', exported: boolean }> = [];

  for (const { regex, type } of patterns) {
    const matches = [...code.matchAll(regex)];
    matches.forEach(match => {
      const name = match[1];
      const exported = match[0].includes('export');

      types.push({ name, type, exported });
    });
  }

  return types;
}
