/**
 * Tree-sitter AST Chunker
 *
 * Multi-language code chunking using tree-sitter Query API
 * Supports: TypeScript, JavaScript, Python
 */

import type { CodeChunk, ChunkConfig } from '../types';
import { generateChunkId } from '@/agents/utils/chunk-id';
import Parser from 'tree-sitter';
import TypeScript from 'tree-sitter-typescript';
import JavaScript from 'tree-sitter-javascript';
import Python from 'tree-sitter-python';

interface LanguageConfig {
  parser: unknown;
  language: unknown;
  queryString: string;
}

// TypeScript/TSX Query - matches all chunkable constructs
const TYPESCRIPT_QUERY = `
  (import_statement) @import

  (function_declaration
    name: (identifier) @function.name) @function

  (method_definition
    name: (property_identifier) @function.name) @function

  (arrow_function) @function.arrow

  (function_expression) @function.expression

  (class_declaration
    name: (type_identifier) @class.name) @class

  (interface_declaration
    name: (type_identifier) @interface.name) @interface

  (type_alias_declaration
    name: (type_identifier) @type.name) @type

  (export_statement) @export

  (lexical_declaration) @constant
  (variable_declaration) @constant
`;

// JavaScript/JSX Query
const JAVASCRIPT_QUERY = `
  (import_statement) @import

  (function_declaration
    name: (identifier) @function.name) @function

  (method_definition
    name: (property_identifier) @function.name) @function

  (arrow_function) @function.arrow

  (function_expression) @function.expression

  (class_declaration
    name: (identifier) @class.name) @class

  (export_statement) @export

  (lexical_declaration) @constant
  (variable_declaration) @constant
`;

// Python Query
const PYTHON_QUERY = `
  (import_statement) @import
  (import_from_statement) @import

  (function_definition
    name: (identifier) @function.name) @function

  (class_definition
    name: (identifier) @class.name) @class

  (expression_statement
    (assignment)) @constant
`;

// Language configuration mapping
const LANGUAGE_MAP: Record<string, LanguageConfig> = {
  ts: {
    parser: TypeScript.typescript,
    language: TypeScript.typescript,
    queryString: TYPESCRIPT_QUERY
  },
  tsx: {
    parser: TypeScript.tsx,
    language: TypeScript.tsx,
    queryString: TYPESCRIPT_QUERY
  },
  js: {
    parser: JavaScript,
    language: JavaScript,
    queryString: JAVASCRIPT_QUERY
  },
  jsx: {
    parser: JavaScript,
    language: JavaScript,
    queryString: JAVASCRIPT_QUERY
  },
  mjs: {
    parser: JavaScript,
    language: JavaScript,
    queryString: JAVASCRIPT_QUERY
  },
  cjs: {
    parser: JavaScript,
    language: JavaScript,
    queryString: JAVASCRIPT_QUERY
  },
  mts: {
    parser: TypeScript.typescript,
    language: TypeScript.typescript,
    queryString: TYPESCRIPT_QUERY
  },
  cts: {
    parser: TypeScript.typescript,
    language: TypeScript.typescript,
    queryString: TYPESCRIPT_QUERY
  },
  py: {
    parser: Python,
    language: Python,
    queryString: PYTHON_QUERY
  },
};

/**
 * Check if tree-sitter can parse this file
 */
export function canParseWithTreeSitter(filePath: string): boolean {
  const extension = getFileExtension(filePath);
  return extension in LANGUAGE_MAP;
}

/**
 * Chunk code using tree-sitter Query API
 */
export function chunkCodeWithTreeSitter(
  content: string,
  filePath: string,
  config: ChunkConfig
): CodeChunk[] {
  const extension = getFileExtension(filePath);
  const languageConfig = LANGUAGE_MAP[extension];

  if (!languageConfig) {
    throw new Error(`Unsupported language for tree-sitter: ${extension}`);
  }

  const chunks: CodeChunk[] = [];

  try {
    // Initialize parser
    const parser = new Parser();
    parser.setLanguage(languageConfig.parser);

    // Parse code
    const tree = parser.parse(content);
    const rootNode = tree.rootNode;

    // Create query using Parser.Query constructor
    const query = new Parser.Query(languageConfig.language, languageConfig.queryString);

    // Execute query to find all matches
    const matches = query.matches(rootNode);

    // Group captures by type
    const importNodes: Parser.SyntaxNode[] = [];
    const otherNodes: Array<{
      node: Parser.SyntaxNode;
      captureName: string;
      nameNode?: Parser.SyntaxNode;
    }> = [];

    for (const match of matches) {
      for (const capture of match.captures) {
        const captureName = capture.name;

        // Group all imports together
        if (captureName === 'import') {
          importNodes.push(capture.node);
        }
        // Collect other nodes with their names
        else if (!captureName.includes('.')) {
          // Find associated name capture if exists
          const nameCapture = match.captures.find((c: Parser.QueryCapture) =>
            c.name === `${captureName}.name`
          );

          otherNodes.push({
            node: capture.node,
            captureName,
            nameNode: nameCapture?.node,
          });
        }
      }
    }

    // Create single chunk for all imports
    if (importNodes.length > 0) {
      const firstImport = importNodes[0];
      const lastImport = importNodes[importNodes.length - 1];
      const startLine = firstImport.startPosition.row + 1;
      const endLine = lastImport.endPosition.row + 1;
      const importContent = getNodeContent(firstImport, lastImport, content);

      chunks.push({
        id: generateChunkId(filePath, firstImport.startIndex, lastImport.endIndex),
        content: importContent,
        file_path: filePath,
        start_line: startLine,
        end_line: endLine,
        type: 'import',
        chunkingMethod: 'AST',
        semantic_info: {
          tags: [extension, 'imports'],
        },
      });
    }

    // Create chunks for other captured nodes
    for (const { node, captureName, nameNode } of otherNodes) {
      const nodeChunk = createChunkFromCapture(
        node,
        captureName,
        nameNode,
        content,
        filePath,
        extension,
        config
      );

      if (nodeChunk) {
        chunks.push(nodeChunk);
      }
    }

    // If no chunks created, fallback to single chunk
    if (chunks.length === 0) {
      chunks.push(createFallbackChunk(content, filePath));
    }
  } catch (error) {
    console.warn(`Tree-sitter parsing failed for ${filePath}:`, error);
    chunks.push(createFallbackChunk(content, filePath));
  }

  return chunks;
}

/**
 * Create chunk from Query API capture
 */
function createChunkFromCapture(
  node: Parser.SyntaxNode,
  captureName: string,
  nameNode: Parser.SyntaxNode | undefined,
  content: string,
  filePath: string,
  extension: string,
  config: ChunkConfig
): CodeChunk | null {
  // Skip empty nodes
  if (node.startIndex === node.endIndex) {
    return null;
  }

  const startLine = node.startPosition.row + 1;
  const endLine = node.endPosition.row + 1;
  const nodeContent = content.substring(node.startIndex, node.endIndex).trim();

  // Skip if content is too small
  if (nodeContent.length < config.minChunkSize) {
    return null;
  }

  // Determine chunk type and semantic info from capture name
  const { type, tags, functionName, className } = analyzeCapture(
    captureName,
    nameNode,
    node
  );

  // Create chunk
  return {
    id: generateChunkId(filePath, node.startIndex, node.endIndex),
    content: nodeContent,
    file_path: filePath,
    start_line: startLine,
    end_line: endLine,
    type,
    chunkingMethod: 'AST',
    semantic_info: {
      function_name: functionName,
      class_name: className,
      tags: [...tags, extension],
    },
  };
}

/**
 * Analyze capture to determine chunk type and metadata
 */
function analyzeCapture(
  captureName: string,
  nameNode: Parser.SyntaxNode | undefined,
  node: Parser.SyntaxNode
): {
  type: CodeChunk['type'];
  tags: string[];
  functionName?: string;
  className?: string;
} {
  const tags: string[] = [];
  let type: CodeChunk['type'] = 'constant';
  let functionName: string | undefined;
  let className: string | undefined;

  // Map capture names to chunk types
  if (captureName === 'function' || captureName.startsWith('function.')) {
    type = 'function';
    functionName = nameNode?.text;
    tags.push('function');

    // Check for async
    if (hasModifier(node, 'async')) {
      tags.push('async');
    }
  } else if (captureName === 'class') {
    type = 'class';
    className = nameNode?.text;
    tags.push('class');
  } else if (captureName === 'interface') {
    type = 'interface';
    className = nameNode?.text;
    tags.push('interface', 'types');
  } else if (captureName === 'type') {
    type = 'interface';
    className = nameNode?.text;
    tags.push('type', 'types');
  } else if (captureName === 'export') {
    tags.push('export');
    // Try to determine the actual exported type
    const declaration = node.childForFieldName('declaration');
    if (declaration) {
      if (declaration.type.includes('function')) {
        type = 'function';
        functionName = declaration.childForFieldName('name')?.text;
      } else if (declaration.type.includes('class')) {
        type = 'class';
        className = declaration.childForFieldName('name')?.text;
      }
    }
  } else if (captureName === 'constant') {
    type = 'constant';
    tags.push('constant');
  }

  // Check for export modifier
  if (hasModifier(node, 'export')) {
    tags.push('export');
  }

  return { type, tags, functionName, className };
}

/**
 * Check if node has a specific modifier
 */
function hasModifier(node: Parser.SyntaxNode, modifierName: string): boolean {
  // Check in text content for the modifier keyword
  const text = node.text;
  const modifierRegex = new RegExp(`\\b${modifierName}\\b`);
  return modifierRegex.test(text);
}

/**
 * Get content between two nodes
 */
function getNodeContent(
  startNode: Parser.SyntaxNode,
  endNode: Parser.SyntaxNode,
  content: string
): string {
  return content.substring(startNode.startIndex, endNode.endIndex).trim();
}

/**
 * Get file extension without dot
 */
function getFileExtension(filePath: string): string {
  const match = filePath.match(/\.([^.]+)$/);
  return match ? match[1] : '';
}

/**
 * Create fallback chunk for unparseable content
 */
function createFallbackChunk(content: string, filePath: string): CodeChunk {
  return {
    id: generateChunkId(filePath, 0, content.length),
    content,
    file_path: filePath,
    start_line: 1,
    end_line: content.split('\n').length,
    type: 'constant',
    chunkingMethod: 'line-based',
    semantic_info: {
      tags: ['fallback'],
    },
  };
}
