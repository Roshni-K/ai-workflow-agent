/**
 * Advanced code extractors utility for TypeScript/JavaScript code analysis
 * Provides detailed extraction of functions, classes, imports, exports, and types
 */

import { DetailedFunctionInfo, DetailedImportInfo, DetailedClassInfo, DetailedTypeInfo } from "../types/codeQuality";

  /**
   * Extract function definitions from code with detailed information
   */
  export function extractFunctionDefinitions(code: string): DetailedFunctionInfo[] {
    const patterns = [
      /(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)/g,
      /(?:export\s+)?const\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(?:async\s+)?\(/g,
      /([A-Za-z_$][A-Za-z0-9_$]*)\s*:\s*(?:async\s+)?\(/g, // object method with colon
      /(?:(?:public|private|protected|static)\s+)?(?:async\s+)?([A-Za-z_$][A-Za-z0-9_$]*)\s*\([^)]*\)\s*:\s*[^{]+\s*{/g // class methods
    ];

    const functions: DetailedFunctionInfo[] = [];

    for (const pattern of patterns) {
      const matches = [...code.matchAll(pattern)];
      matches.forEach(match => {
        const name = match[1];
        const fullMatch = match[0];
        const async = /async/.test(fullMatch);
        const exported = /export/.test(fullMatch);

        if (name && name.length > 1 && name !== 'constructor') { // Exclude constructor
          functions.push({ name, async, exported });
        }
      });
    }

    return functions;
  }

  /**
   * Extract detailed import statements from code
   */
  function extractDetailedImports(code: string): DetailedImportInfo[] {
    const importPattern = /import\s+(?:\*\s+as\s+\w+|(?:\{[^}]*\}|\w+)(?:\s*,\s*(?:\{[^}]*\}|\w+))*)\s+from\s+['"]([^'"]+)['"]/g;

    const imports: DetailedImportInfo[] = [];
    const matches = [...code.matchAll(importPattern)];

    matches.forEach(match => {
      const module = match[1];
      const isLocal = module.startsWith('./') || module.startsWith('../');

      // Extract imported names (simplified)
      const importPart = match[0].substring(6, match[0].indexOf('from')).trim();
      const names = importPart.includes('{') ?
        [...importPart.matchAll(/\{([^}]*)\}/g)][0]?.[1]?.split(',').map(n => n.trim()) || [] :
        [importPart];

      imports.push({ module, isLocal, names: names.filter(Boolean) });
    });

    return imports;
  }

  /**
   * Extract class definitions from code with detailed information
   */
  export function extractClassDefinitions(code: string): DetailedClassInfo[] {
    const classPattern = /(?:export\s+)?class\s+([A-Za-z_$][A-Za-z0-9_$]*)(?:\s+extends\s+([A-Za-z_$][A-Za-z0-9_$]*))?/g;

    const classes: DetailedClassInfo[] = [];
    const matches = [...code.matchAll(classPattern)];

    matches.forEach(match => {
      const name = match[1];
      const exported = match[0].includes('export');
      const extendsClass = match[2];

      classes.push({ name, exported, extends: extendsClass });
    });

    return classes;
  }

  /**
   * Extract type definitions from TypeScript code
   */
  function extractTypeDefinitions(code: string): DetailedTypeInfo[] {
    const patterns = [
      { regex: /(?:export\s+)?interface\s+([A-Za-z_$][A-Za-z0-9_$]*)/g, type: 'interface' as const },
      { regex: /(?:export\s+)?type\s+([A-Za-z_$][A-Za-z0-9_$]*)/g, type: 'type' as const },
      { regex: /(?:export\s+)?enum\s+([A-Za-z_$][A-Za-z0-9_$]*)/g, type: 'enum' as const }
    ];

    const types: DetailedTypeInfo[] = [];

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


  function extractExports(code: string): string[] {
    const functions = extractFunctionDefinitions(code).filter(f => f.exported).map(f => f.name);
    const classes = extractClassDefinitions(code).filter(c => c.exported).map(c => c.name);
    const types = extractTypeDefinitions(code).filter(t => t.exported).map(t => t.name);

    // Also extract other export patterns not covered above
    const exportPattern = /export\s+(?:default\s+)?(?:const|let|var)\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/g;
    const otherExports: string[] = [];
    let match;

    while ((match = exportPattern.exec(code)) !== null) {
      otherExports.push(match[1]);
    }

    return [...functions, ...classes, ...types, ...otherExports];
  }



  /**
   * Extract all detailed information from code
   */
  export function extractAllDetailed(code: string): {
    functions: DetailedFunctionInfo[];
    classes: DetailedClassInfo[];
    imports: DetailedImportInfo[];
    types: DetailedTypeInfo[];
    exports: string[];
  } {
    return {
      functions: extractFunctionDefinitions(code),
      classes: extractClassDefinitions(code),
      imports: extractDetailedImports(code),
      types: extractTypeDefinitions(code),
      exports: extractExports(code),
    };
  }
