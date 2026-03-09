/**
 * Chunking Selector
 *
 * Routes files to appropriate chunker with intelligent fallback strategies
 * Strategy: Specialized (Svelte/Astro) → Tree-sitter (Code) → RecursiveTextSplitter (Docs/Text)
 */

import type { CodeChunk, ChunkConfig } from './types';
import { DEFAULT_CHUNK_CONFIG } from './types';
import { SVELTE_EXTENSIONS, ASTRO_EXTENSIONS } from './constants';
import { chunkSvelteWithAST } from './strategies/svelte-chunker';
import { chunkAstroWithAST } from './strategies/astro-chunker';
import { chunkCodeWithTreeSitter, canParseWithTreeSitter } from './strategies/tree-sitter-chunker';
import { chunkWithTextSplitter } from './strategies/text-splitter-chunker';

/**
 * Main entry point: Select and run appropriate chunker
 *
 * Strategy:
 * 1. Specialized chunkers for Svelte/Astro (framework-specific handling)
 * 2. Tree-sitter for code files (TS, JS, Python, etc.)
 * 3. RecursiveCharacterTextSplitter for docs/text (markdown, txt, json, yaml, etc.)
 *
 * Why RecursiveTextSplitter over line chunking?
 * - Respects document structure (paragraphs, headers)
 * - Uses smart separators: \n\n, \n, space, character
 * - Built-in overlap for better context
 * - Standard for RAG systems
 */
export async function chunkFile(
  content: string,
  filePath: string,
  config: ChunkConfig = DEFAULT_CHUNK_CONFIG
): Promise<CodeChunk[]> {
  const extension = getFileExtension(filePath);

  // 1. Specialized parsers for framework-specific files
  if (SVELTE_EXTENSIONS.includes(extension)) {
    return chunkSvelteWithAST(content, filePath);
  }

  if (ASTRO_EXTENSIONS.includes(extension)) {
    return chunkAstroWithAST(content, filePath);
  }

  // 2. Tree-sitter for standard code files (TS, JS, Python, etc.)
  if (canParseWithTreeSitter(filePath)) {
    try {
      return chunkCodeWithTreeSitter(content, filePath, config);
    } catch {
      console.warn(`Tree-sitter parsing failed for ${filePath}, falling back to text splitter`);
    }
  }

  // 3. RecursiveCharacterTextSplitter for everything else (markdown, docs, text, config files)
  return chunkWithTextSplitter(content, filePath, config);
}

/**
 * Get file extension with dot (e.g., ".ts", ".svelte")
 */
function getFileExtension(filePath: string): string {
  const match = filePath.match(/(\.[^.]+)$/);
  return match ? match[1] : '';
}

/**
 * Check if file is supported for AST chunking (tree-sitter or specialized)
 */
export function isASTSupported(filePath: string): boolean {
  const extension = getFileExtension(filePath);
  return (
    canParseWithTreeSitter(filePath) ||
    SVELTE_EXTENSIONS.includes(extension) ||
    ASTRO_EXTENSIONS.includes(extension)
  );
}
