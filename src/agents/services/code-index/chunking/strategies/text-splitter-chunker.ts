/**
 * Text Splitter Chunker
 *
 * Fallback chunker using LangChain's RecursiveCharacterTextSplitter
 * Used for markdown, documentation, text files, and any files tree-sitter can't parse
 *
 * Benefits over simple line chunking:
 * - Respects document structure (paragraphs, headers, sections)
 * - Uses smart separators: \n\n, \n, space, character
 * - Built-in overlap for better context preservation
 * - Standard approach for RAG systems
 */

import type { CodeChunk, ChunkConfig } from '../types';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { generateChunkId } from '@/agents/utils/chunk-id';

/**
 * Chunk content using RecursiveCharacterTextSplitter
 *
 * This is the standard fallback for files that can't be parsed by tree-sitter:
 * - Markdown files (.md)
 * - Documentation files (.txt, .rst)
 * - Config files (.json, .yaml, .toml)
 * - Any other text files
 */
export async function chunkWithTextSplitter(
  content: string,
  filePath: string,
  config: ChunkConfig
): Promise<CodeChunk[]> {
  const chunks: CodeChunk[] = [];

  try {
    // Create splitter with code-friendly separators
    const splitter = RecursiveCharacterTextSplitter.fromLanguage('markdown', {
      chunkSize: config.maxChunkSize,
      chunkOverlap: config.overlapLines * 10, // Approximate: 10 chars per line
    });

    // Split the text
    const splits = await splitter.splitText(content);

    // Convert splits to chunks
    let currentLineOffset = 0;

    for (let i = 0; i < splits.length; i++) {
      const split = splits[i];

      // Skip empty or too-small chunks
      if (split.trim().length < config.minChunkSize) {
        continue;
      }

      // Calculate line numbers for this chunk
      const chunkLines = split.split('\n').length;
      const startLine = currentLineOffset + 1;
      const endLine = currentLineOffset + chunkLines;

      // Update offset for next chunk
      currentLineOffset = endLine;

      chunks.push({
        id: generateChunkId(filePath, i, split),
        content: split,
        file_path: filePath,
        start_line: startLine,
        end_line: endLine,
        type: determineChunkType(filePath, split),
        chunkingMethod: 'AST', // Keep consistent with other chunkers
        semantic_info: {
          tags: ['text-splitter', getFileType(filePath)],
        },
      });
    }

    // Ensure at least one chunk
    if (chunks.length === 0) {
      chunks.push(createSingleChunk(content, filePath));
    }
  } catch (error) {
    console.warn(`Text splitting failed for ${filePath}, creating single chunk:`, error);
    chunks.push(createSingleChunk(content, filePath));
  }

  return chunks;
}

/**
 * Determine chunk type based on file and content
 */
function determineChunkType(filePath: string, content: string): CodeChunk['type'] {
  const extension = getFileType(filePath);

  // Markdown/doc files
  if (['md', 'txt', 'rst'].includes(extension)) {
    if (content.trim().startsWith('#')) {
      return 'comment'; // Markdown headers as comments
    }
    return 'constant'; // Default for text content
  }

  // Config files
  if (['json', 'yaml', 'yml', 'toml'].includes(extension)) {
    return 'constant';
  }

  return 'constant';
}

/**
 * Get file extension without dot
 */
function getFileType(filePath: string): string {
  const match = filePath.match(/\.([^.]+)$/);
  return match ? match[1] : 'txt';
}

/**
 * Create a single chunk for the entire file (fallback)
 */
function createSingleChunk(content: string, filePath: string): CodeChunk {
  const lines = content.split('\n');

  return {
    id: generateChunkId(filePath, 0, content),
    content,
    file_path: filePath,
    start_line: 1,
    end_line: lines.length,
    type: 'constant',
    chunkingMethod: 'AST',
    semantic_info: {
      tags: ['text-splitter', 'full-file', getFileType(filePath)],
    },
  };
}
