/**
 * Svelte AST Chunker
 *
 * Uses official svelte/compiler to parse Svelte components into semantic chunks
 * Maintains relationships between script, template, and style sections
 */

import type { CodeChunk } from '../types';
import { parse } from 'svelte/compiler';
import { generateChunkId } from '@/agents/utils/chunk-id';

interface SvelteASTNode {
  type: string;
  start?: number;
  end?: number;
  id?: { name: string };
  name?: string;
  declaration?: SvelteASTNode;
  declarations?: Array<{
    id?: { name: string };
    init?: { type: string };
  }>;
}

interface SvelteAST {
  instance?: {
    type: 'Script';
    content: {
      type: 'Program';
      body: SvelteASTNode[];
      start: number;
      end: number;
    };
  };
  module?: {
    type: 'Script';
    content: {
      type: 'Program';
      body: SvelteASTNode[];
    };
  };
  css?: {
    type: 'StyleSheet';
    content: {
      styles: string;
    };
  };
  fragment: {
    type: 'Fragment';
    nodes: SvelteASTNode[];
  };
}

export function chunkSvelteWithAST(
  content: string,
  filePath: string
): CodeChunk[] {
  const chunks: CodeChunk[] = [];
  const componentName = extractComponentName(filePath);

  try {
    // Parse with Svelte compiler (modern AST for Svelte 5)
    const ast = parse(content, { modern: true }) as unknown as SvelteAST;

    // Extract chunks from instance script (<script> tag)
    if (ast.instance?.content?.body) {
      const instanceChunks = extractScriptChunks(
        ast.instance.content.body,
        content,
        filePath,
        'instance',
        componentName
      );
      chunks.push(...instanceChunks);
    }

    // Extract chunks from module script (<script context="module">)
    if (ast.module?.content?.body) {
      const moduleChunks = extractScriptChunks(
        ast.module.content.body,
        content,
        filePath,
        'module',
        componentName
      );
      chunks.push(...moduleChunks);
    }

    // Extract template chunk (single chunk for readability)
    if (ast.fragment?.nodes && ast.fragment.nodes.length > 0) {
      const templateChunk = createTemplateChunk(ast.fragment.nodes, content, filePath, componentName);
      if (templateChunk) {
        chunks.push(templateChunk);
      }
    }

    // Extract CSS chunk
    if (ast.css?.content?.styles) {
      const cssChunk = createCSSChunk(ast.css.content.styles, filePath, componentName);
      chunks.push(cssChunk);
    }

    // If no chunks were created, fallback to single chunk
    if (chunks.length === 0) {
      chunks.push(createFallbackChunk(content, filePath));
    }
  } catch (error) {
    console.warn(`Svelte AST parsing failed for ${filePath}, creating fallback chunk:`, error);
    chunks.push(createFallbackChunk(content, filePath));
  }

  return chunks;
}

/**
 * Extract component name from file path
 */
function extractComponentName(filePath: string): string {
  const match = filePath.match(/([^/]+)\.svelte$/);
  return match ? match[1] : 'Unknown';
}

/**
 * Extract chunks from script AST nodes
 */
function extractScriptChunks(
  nodes: SvelteASTNode[],
  fullContent: string,
  filePath: string,
  scriptType: 'instance' | 'module',
  componentName: string
): CodeChunk[] {
  const chunks: CodeChunk[] = [];
  const lines = fullContent.split('\n');

  // Group imports together
  const imports: SvelteASTNode[] = [];
  const others: SvelteASTNode[] = [];

  for (const node of nodes) {
    if (node.type === 'ImportDeclaration') {
      imports.push(node);
    } else {
      others.push(node);
    }
  }

  // Create single chunk for all imports
  if (imports.length > 0) {
    const firstImport = imports[0];
    const lastImport = imports[imports.length - 1];
    const importContent = extractNodeContent(firstImport, lastImport, lines);

    chunks.push({
      id: generateChunkId(filePath, firstImport.start ?? 0, lastImport.end ?? 0),
      content: importContent,
      file_path: filePath,
      start_line: getLineNumber(fullContent, firstImport.start ?? 0),
      end_line: getLineNumber(fullContent, lastImport.end ?? 0),
      type: 'import',
      chunkingMethod: 'AST',
      semantic_info: {
        component_name: componentName,
        tags: ['svelte', scriptType, 'imports'],
      },
    });
  }

  // Create individual chunks for other nodes
  for (const node of others) {
    const chunk = createChunkFromNode(node, lines, fullContent, filePath, scriptType, componentName);
    if (chunk) {
      chunks.push(chunk);
    }
  }

  return chunks;
}

/**
 * Create chunk from AST node
 */
function createChunkFromNode(
  node: SvelteASTNode,
  lines: string[],
  fullContent: string,
  filePath: string,
  scriptType: 'instance' | 'module',
  componentName: string
): CodeChunk | null {
  if (!node.start || node.start === node.end) {
    return null;
  }

  const nodeContent = extractNodeContent(node, node, lines);
  const startLine = getLineNumber(fullContent, node.start ?? 0);
  const endLine = getLineNumber(fullContent, node.end ?? 0);

  // Determine chunk type and extract semantic info
  const { type, semanticInfo } = analyzeNode(node, nodeContent, scriptType, componentName);

  return {
    id: generateChunkId(filePath, node.start ?? 0, node.end ?? 0),
    content: nodeContent,
    file_path: filePath,
    start_line: startLine,
    end_line: endLine,
    type,
    chunkingMethod: 'AST',
    semantic_info: semanticInfo,
  };
}

/**
 * Analyze AST node to determine type and semantic info
 */
function analyzeNode(
  node: SvelteASTNode,
  content: string,
  scriptType: 'instance' | 'module',
  componentName: string
): {
  type: CodeChunk['type'];
  semanticInfo: CodeChunk['semantic_info'];
} {
  const tags: string[] = ['svelte', scriptType];
  let type: CodeChunk['type'] = 'constant';
  let functionName: string | undefined;
  let className: string | undefined;

  // Analyze based on node type
  switch (node.type) {
    case 'FunctionDeclaration':
      type = 'function';
      functionName = node.id?.name;
      tags.push('function');
      break;

    case 'VariableDeclaration': {
      const decl = node.declarations?.[0];
      const varName = decl?.id?.name;

      if (
        decl?.init?.type === 'ArrowFunctionExpression' ||
        decl?.init?.type === 'FunctionExpression'
      ) {
        type = 'function';
        functionName = varName;
        tags.push('function');
      } else if (
        content.includes('$state') ||
        content.includes('$derived') ||
        content.includes('$effect')
      ) {
        tags.push('rune', 'reactive');
      } else if (content.includes('$props')) {
        tags.push('props', 'reactive');
      }
      break;
    }

    case 'TSInterfaceDeclaration':
    case 'TSTypeAliasDeclaration':
      type = 'interface';
      className = node.id?.name;
      tags.push('typescript', 'types');
      break;

    case 'ClassDeclaration':
      type = 'class';
      className = node.id?.name;
      tags.push('class');
      break;

    case 'ExportNamedDeclaration':
    case 'ExportDefaultDeclaration': {
      tags.push('export');
      if (node.declaration) {
        const result = analyzeNode(node.declaration, content, scriptType, componentName);
        type = result.type;
        functionName = result.semanticInfo?.function_name;
        className = result.semanticInfo?.class_name;
        tags.push(...(result.semanticInfo?.tags || []));
      }
      break;
    }
  }

  return {
    type,
    semanticInfo: {
      function_name: functionName,
      class_name: className,
      component_name: componentName,
      tags,
    },
  };
}

/**
 * Create single template chunk (keeps template together for context)
 */
function createTemplateChunk(
  nodes: SvelteASTNode[],
  fullContent: string,
  filePath: string,
  componentName: string
): CodeChunk | null {
  if (nodes.length === 0) return null;

  // Find the template section in the original content
  const firstNode = nodes[0];
  const lastNode = nodes[nodes.length - 1];

  if (!firstNode.start || !lastNode.end) return null;

  const content = fullContent.substring(firstNode.start, lastNode.end);
  const startLine = getLineNumber(fullContent, firstNode.start);
  const endLine = getLineNumber(fullContent, lastNode.end);

  return {
    id: generateChunkId(filePath, firstNode.start, lastNode.end),
    content,
    file_path: filePath,
    start_line: startLine,
    end_line: endLine,
    type: 'constant',
    chunkingMethod: 'AST',
    semantic_info: {
      component_name: componentName,
      tags: ['svelte', 'template'],
    },
  };
}

/**
 * Create CSS chunk
 */
function createCSSChunk(styles: string, filePath: string, componentName: string): CodeChunk {
  return {
    id: generateChunkId(filePath, 0, styles.length),
    content: styles,
    file_path: filePath,
    start_line: 1,
    end_line: styles.split('\n').length,
    type: 'constant',
    chunkingMethod: 'AST',
    semantic_info: {
      component_name: componentName,
      tags: ['svelte', 'css', 'styles'],
    },
  };
}

/**
 * Create fallback chunk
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
      tags: ['svelte', 'fallback'],
    },
  };
}

/**
 * Extract content for a node from source
 */
function extractNodeContent(startNode: SvelteASTNode, endNode: SvelteASTNode, lines: string[]): string {
  const start = startNode.start ?? 0;
  const end = endNode.end ?? 0;
  return lines.join('\n').substring(start, end);
}

/**
 * Get line number from character offset
 */
function getLineNumber(content: string, offset: number): number {
  const textBefore = content.substring(0, offset);
  return textBefore.split('\n').length;
}

