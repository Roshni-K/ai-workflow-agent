/**
 * Tree-sitter Metadata Extractor
 *
 * Extracts rich metadata from code chunks using tree-sitter AST
 * More accurate than regex-based extraction
 */

import Parser from 'tree-sitter';
import TypeScript from 'tree-sitter-typescript';
import JavaScript from 'tree-sitter-javascript';
import Python from 'tree-sitter-python';

export interface ChunkMetadata {
  filePath: string;
  fileName: string;
  directory: string;
  fileType: string;
  constants: string[];
  types: string[];
  functions: string[];
  classes: string[];
  imports: string[];
  exports: string[];
  keywords: string[];
  comments: string[];
  description: string;
  startLine: number;
  endLine: number;
  lineCount: number;
}

// Language configuration
const LANGUAGE_PARSERS: Record<string, unknown> = {
  ts: TypeScript.typescript,
  tsx: TypeScript.tsx,
  js: JavaScript,
  jsx: JavaScript,
  mjs: JavaScript,
  cjs: JavaScript,
  mts: TypeScript.typescript,
  cts: TypeScript.typescript,
  py: Python,
};

export class TreeSitterMetadataExtractor {
  private parsers: Map<string, Parser> = new Map();

  /**
   * Get or create parser for language
   */
  private getParser(fileType: string): Parser | null {
    const language = LANGUAGE_PARSERS[fileType];
    if (!language) {
      return null;
    }

    if (!this.parsers.has(fileType)) {
      const parser = new Parser();
      // Type assertion is safe here - language grammars match Parser.setLanguage signature
      parser.setLanguage(language as Parameters<Parser['setLanguage']>[0]);
      this.parsers.set(fileType, parser);
    }

    return this.parsers.get(fileType)!;
  }

  /**
   * Extract metadata from code chunk using tree-sitter
   */
  extractMetadata(
    chunkContent: string,
    filePath: string,
    startLine: number,
    endLine: number
  ): ChunkMetadata {
    const fileType = this.getFileType(filePath);
    const parser = this.getParser(fileType);

    // Fallback to simple extraction if tree-sitter not available
    if (!parser) {
      return this.extractMetadataFallback(chunkContent, filePath, startLine, endLine);
    }

    try {
      const tree = parser.parse(chunkContent);
      const rootNode = tree.rootNode;

      const metadata: ChunkMetadata = {
        filePath,
        fileName: this.getFileName(filePath),
        directory: this.getDirectory(filePath),
        fileType,
        constants: this.extractConstantsFromAST(rootNode, chunkContent),
        types: this.extractTypesFromAST(rootNode, chunkContent),
        functions: this.extractFunctionsFromAST(rootNode, chunkContent),
        classes: this.extractClassesFromAST(rootNode, chunkContent),
        imports: this.extractImportsFromAST(rootNode, chunkContent),
        exports: this.extractExportsFromAST(rootNode, chunkContent),
        keywords: this.extractKeywordsFromAST(rootNode, chunkContent),
        comments: this.extractCommentsFromAST(rootNode, chunkContent),
        description: '',
        startLine,
        endLine,
        lineCount: endLine - startLine + 1,
      };

      // Generate description from extracted metadata
      metadata.description = this.generateDescription(metadata);

      return metadata;
    } catch (error) {
      console.warn(`Tree-sitter metadata extraction failed for ${filePath}:`, error);
      return this.extractMetadataFallback(chunkContent, filePath, startLine, endLine);
    }
  }

  /**
   * Extract constants from AST (UPPERCASE identifiers)
   */
  private extractConstantsFromAST(node: Parser.SyntaxNode, _content: string): string[] {
    const constants = new Set<string>();

    this.traverseNode(node, (n) => {
      if (n.type === 'variable_declarator' || n.type === 'identifier') {
        const text = n.text;
        // UPPERCASE constants
        if (/^[A-Z_][A-Z0-9_]{2,}$/.test(text)) {
          constants.add(text);
        }
      }
    });

    return Array.from(constants);
  }

  /**
   * Extract types from AST (interfaces, type aliases, classes)
   */
  private extractTypesFromAST(node: Parser.SyntaxNode, _content: string): string[] {
    const types = new Set<string>();

    this.traverseNode(node, (n) => {
      if (
        n.type === 'interface_declaration' ||
        n.type === 'type_alias_declaration' ||
        n.type === 'class_declaration'
      ) {
        const name = n.childForFieldName('name');
        if (name) {
          types.add(name.text);
        }
      }

      // Type annotations
      if (n.type === 'type_identifier') {
        types.add(n.text);
      }
    });

    return Array.from(types);
  }

  /**
   * Extract functions from AST
   */
  private extractFunctionsFromAST(node: Parser.SyntaxNode, _content: string): string[] {
    const functions = new Set<string>();

    this.traverseNode(node, (n) => {
      if (
        n.type === 'function_declaration' ||
        n.type === 'method_definition' ||
        n.type === 'function_definition' // Python
      ) {
        const name = n.childForFieldName('name');
        if (name) {
          functions.add(name.text);
        }
      }

      // Arrow functions and function expressions assigned to variables
      if (n.type === 'variable_declarator') {
        const name = n.childForFieldName('name');
        const value = n.childForFieldName('value');
        if (
          name &&
          value &&
          (value.type === 'arrow_function' || value.type === 'function_expression')
        ) {
          functions.add(name.text);
        }
      }
    });

    return Array.from(functions);
  }

  /**
   * Extract classes from AST
   */
  private extractClassesFromAST(node: Parser.SyntaxNode, _content: string): string[] {
    const classes = new Set<string>();

    this.traverseNode(node, (n) => {
      if (n.type === 'class_declaration' || n.type === 'class_definition') {
        const name = n.childForFieldName('name');
        if (name) {
          classes.add(name.text);
        }
      }
    });

    return Array.from(classes);
  }

  /**
   * Extract imports from AST
   */
  private extractImportsFromAST(node: Parser.SyntaxNode, _content: string): string[] {
    const imports = new Set<string>();

    this.traverseNode(node, (n) => {
      if (n.type === 'import_statement' || n.type === 'import_from_statement') {
        // Extract imported names
        this.traverseNode(n, (child) => {
          if (
            child.type === 'identifier' ||
            child.type === 'import_specifier' ||
            child.type === 'dotted_name'
          ) {
            const text = child.text;
            if (text && text.length > 0) {
              imports.add(text);
            }
          }
        });
      }
    });

    return Array.from(imports);
  }

  /**
   * Extract exports from AST
   */
  private extractExportsFromAST(node: Parser.SyntaxNode, _content: string): string[] {
    const exports = new Set<string>();

    this.traverseNode(node, (n) => {
      if (n.type === 'export_statement') {
        const declaration = n.childForFieldName('declaration');
        if (declaration) {
          const name = declaration.childForFieldName('name');
          if (name) {
            exports.add(name.text);
          }
        }

        // Named exports
        this.traverseNode(n, (child) => {
          if (child.type === 'export_specifier') {
            const name = child.childForFieldName('name');
            if (name) {
              exports.add(name.text);
            }
          }
        });
      }
    });

    return Array.from(exports);
  }

  /**
   * Extract domain keywords from identifiers
   */
  private extractKeywordsFromAST(node: Parser.SyntaxNode, _content: string): string[] {
    const keywords = new Set<string>();

    this.traverseNode(node, (n) => {
      if (n.type === 'identifier' || n.type === 'property_identifier') {
        const text = n.text;

        // Skip common keywords
        if (this.isCommonKeyword(text)) {
          return;
        }

        // Split camelCase/PascalCase into words
        const words = text.split(/(?=[A-Z])/).map((w) => w.toLowerCase());

        words.forEach((word) => {
          if (word.length >= 3) {
            keywords.add(word);
          }
        });
      }
    });

    return Array.from(keywords);
  }

  /**
   * Extract comments from AST
   */
  private extractCommentsFromAST(node: Parser.SyntaxNode, _content: string): string[] {
    const comments: string[] = [];

    this.traverseNode(node, (n) => {
      if (n.type === 'comment') {
        const text = n.text
          .replace(/^\/\/\s*/, '') // Remove // prefix
          .replace(/^\/\*\*?\s*/, '') // Remove /* or /** prefix
          .replace(/\s*\*\/$/, '') // Remove */ suffix
          .replace(/^\s*\*\s?/gm, '') // Remove leading * from JSDoc lines
          .trim();

        if (text.length > 0) {
          comments.push(text);
        }
      }
    });

    return comments;
  }

  /**
   * Traverse AST nodes
   */
  private traverseNode(node: Parser.SyntaxNode, callback: (node: Parser.SyntaxNode) => void): void {
    callback(node);

    for (const child of node.children) {
      this.traverseNode(child, callback);
    }
  }

  /**
   * Generate description from metadata
   */
  private generateDescription(metadata: ChunkMetadata): string {
    // Use comments first
    if (metadata.comments.length > 0) {
      return metadata.comments[0];
    }

    // Generate from structure
    if (metadata.exports.length > 0) {
      return `Exports: ${metadata.exports.join(', ')}`;
    }

    if (metadata.functions.length > 0) {
      return `Functions: ${metadata.functions.join(', ')}`;
    }

    if (metadata.classes.length > 0) {
      return `Classes: ${metadata.classes.join(', ')}`;
    }

    return 'Code implementation';
  }

  /**
   * Fallback to regex-based extraction
   */
  private extractMetadataFallback(
    chunkContent: string,
    filePath: string,
    startLine: number,
    endLine: number
  ): ChunkMetadata {
    const fileType = this.getFileType(filePath);

    return {
      filePath,
      fileName: this.getFileName(filePath),
      directory: this.getDirectory(filePath),
      fileType,
      constants: this.extractConstantsRegex(chunkContent),
      types: this.extractTypesRegex(chunkContent),
      functions: this.extractFunctionsRegex(chunkContent),
      classes: this.extractClassesRegex(chunkContent),
      imports: this.extractImportsRegex(chunkContent),
      exports: this.extractExportsRegex(chunkContent),
      keywords: this.extractKeywordsRegex(chunkContent),
      comments: this.extractCommentsRegex(chunkContent),
      description: 'Code implementation',
      startLine,
      endLine,
      lineCount: endLine - startLine + 1,
    };
  }

  // Regex-based fallback methods
  private extractConstantsRegex(code: string): string[] {
    const matches = code.match(/\b[A-Z_][A-Z0-9_]{2,}\b/g) || [];
    return [...new Set(matches)];
  }

  private extractTypesRegex(code: string): string[] {
    const types = new Set<string>();
    const typeMatches = code.matchAll(/(?:type|interface|class)\s+([A-Z][a-zA-Z0-9]*)/g);
    for (const match of typeMatches) {
      types.add(match[1]);
    }
    return Array.from(types);
  }

  private extractFunctionsRegex(code: string): string[] {
    const functions = new Set<string>();
    const functionMatches = code.matchAll(
      /(?:function|const|async)\s+([a-z][a-zA-Z0-9]*)\s*[=(]/g
    );
    for (const match of functionMatches) {
      functions.add(match[1]);
    }
    return Array.from(functions);
  }

  private extractClassesRegex(code: string): string[] {
    const classes = new Set<string>();
    const classMatches = code.matchAll(/class\s+([A-Z][a-zA-Z0-9]*)/g);
    for (const match of classMatches) {
      classes.add(match[1]);
    }
    return Array.from(classes);
  }

  private extractImportsRegex(code: string): string[] {
    const imports = new Set<string>();
    const importMatches = code.matchAll(
      /import\s+(?:{([^}]+)}|([a-zA-Z0-9_]+))\s+from\s+['"]([^'"]+)['"]/g
    );
    for (const match of importMatches) {
      const namedImports = match[1]?.split(',').map((s) => s.trim()) || [];
      const defaultImport = match[2];
      if (defaultImport) imports.add(defaultImport);
      namedImports.forEach((name) => imports.add(name));
    }
    return Array.from(imports);
  }

  private extractExportsRegex(code: string): string[] {
    const exports = new Set<string>();
    const exportMatches = code.matchAll(/export\s+(?:const|function|class)\s+([a-zA-Z0-9_]+)/g);
    for (const match of exportMatches) {
      exports.add(match[1]);
    }
    return Array.from(exports);
  }

  private extractKeywordsRegex(code: string): string[] {
    const keywords = new Set<string>();
    const identifiers = code.match(/\b[a-zA-Z][a-zA-Z0-9_]*\b/g) || [];

    for (const identifier of identifiers) {
      if (this.isCommonKeyword(identifier)) continue;
      const words = identifier.split(/(?=[A-Z])/).map((w) => w.toLowerCase());
      words.forEach((word) => {
        if (word.length >= 3) {
          keywords.add(word);
        }
      });
    }

    return Array.from(keywords);
  }

  private extractCommentsRegex(code: string): string[] {
    const comments: string[] = [];
    const singleLineMatches = code.matchAll(/\/\/\s*(.+)/g);
    for (const match of singleLineMatches) {
      comments.push(match[1].trim());
    }

    const multiLineMatches = code.matchAll(/\/\*\*?\s*([\s\S]*?)\*\//g);
    for (const match of multiLineMatches) {
      const cleanComment = match[1].replace(/^\s*\*\s?/gm, '').trim();
      if (cleanComment.length > 0) {
        comments.push(cleanComment);
      }
    }

    return comments;
  }

  // Helper methods
  private getFileName(filePath: string): string {
    return filePath.split('/').pop() || '';
  }

  private getDirectory(filePath: string): string {
    const parts = filePath.split('/');
    parts.pop();
    return parts.join('/');
  }

  private getFileType(filePath: string): string {
    const match = filePath.match(/\.([^.]+)$/);
    return match ? match[1] : '';
  }

  private isCommonKeyword(word: string): boolean {
    const common = new Set([
      'const',
      'let',
      'var',
      'function',
      'class',
      'interface',
      'type',
      'import',
      'export',
      'from',
      'return',
      'if',
      'else',
      'for',
      'while',
      'true',
      'false',
      'null',
      'undefined',
      'this',
      'new',
      'async',
      'await',
    ]);

    return common.has(word.toLowerCase());
  }
}
