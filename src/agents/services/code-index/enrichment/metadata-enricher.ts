/**
 * Chunk Metadata Enricher
 *
 * Enriches AST chunks with domain-specific metadata during chunking.
 * This solves the problem of embedding raw code without semantic vocabulary.
 *
 * Strategy: For each chunk, extract:
 * 1. Code identifiers (constants, types, functions)
 * 2. Domain vocabulary (keywords from identifiers)
 * 3. Natural language (comments)
 * 4. File context
 */

import type { CodeChunk } from '../chunking/types';
import { TreeSitterMetadataExtractor } from './tree-sitter-metadata';
import type { ChunkMetadata as ExtractedMetadata } from './tree-sitter-metadata';

export interface StorageMetadata {
  chunk_id: string;
  file_path: string;
  start_line: number;
  end_line: number;
  chunk_type: string;
  chunking_method: string;
  function_name: string;
  class_name: string;
  tags: string;
  constants: string;
  types: string;
  functions: string;
  classes: string;
  keywords: string;
  description: string;
  file_name: string;
  directory: string;
  file_type: string;
  content: string;
  repository?: string;
  [key: string]: string | number | undefined;
}

export interface EnrichedCodeChunk extends CodeChunk {
  // Add metadata fields
  metadata: {
    // Code structure
    constants: string[];
    types: string[];
    functions: string[];
    classes: string[];
    imports: string[];
    exports: string[];

    // Domain vocabulary
    keywords: string[];

    // Natural language
    comments: string[];
    description: string;

    // File context
    fileName: string;
    directory: string;
    fileType: string;
  };

  // Enhanced text for embedding (code + metadata)
  embeddingText: string;
}

export class ChunkMetadataEnricher {
  private metadataExtractor: TreeSitterMetadataExtractor;

  constructor() {
    this.metadataExtractor = new TreeSitterMetadataExtractor();
  }

  /**
   * Enrich a single chunk with metadata
   */
  enrichChunk(chunk: CodeChunk): EnrichedCodeChunk {
    // Extract metadata from chunk content
    const extractedMetadata = this.metadataExtractor.extractMetadata(
      chunk.content,
      chunk.file_path,
      chunk.start_line,
      chunk.end_line
    );

    // Build enhanced text for embedding
    const embeddingText = this.buildEmbeddingText(chunk, extractedMetadata);

    return {
      ...chunk,
      metadata: {
        constants: extractedMetadata.constants,
        types: extractedMetadata.types,
        functions: extractedMetadata.functions,
        classes: extractedMetadata.classes,
        imports: extractedMetadata.imports,
        exports: extractedMetadata.exports,
        keywords: extractedMetadata.keywords,
        comments: extractedMetadata.comments,
        description: extractedMetadata.description,
        fileName: extractedMetadata.fileName,
        directory: extractedMetadata.directory,
        fileType: extractedMetadata.fileType,
      },
      embeddingText,
    };
  }

  /**
   * Enrich multiple chunks
   */
  enrichChunks(chunks: CodeChunk[]): EnrichedCodeChunk[] {
    return chunks.map(chunk => this.enrichChunk(chunk));
  }

  /**
   * Build rich embedding text combining code + metadata
   *
   * This is the key: we create text that includes domain vocabulary
   * so embeddings capture semantic meaning, not just syntax.
   *
   * Note: Empty strings ('') are added as delimiters between sections to:
   * 1. Create visual separation when joined with '\n'
   * 2. Help embedding models distinguish between different semantic sections
   * 3. Improve readability for debugging
   */
  private buildEmbeddingText(chunk: CodeChunk, metadata: ExtractedMetadata): string {
    const sections: string[] = [];

    // 1. CODE SECTION
    sections.push('[CODE]');
    sections.push(chunk.content);
    sections.push(''); // Section delimiter

    // 2. CONTEXT SECTION
    sections.push('[CONTEXT]');
    sections.push(`File: ${chunk.file_path}`);
    sections.push(`Type: ${chunk.type}`);
    sections.push(`Lines: ${chunk.start_line}-${chunk.end_line}`);

    // Add semantic info from AST
    if (chunk.semantic_info) {
      if (chunk.semantic_info.function_name) {
        sections.push(`Function: ${chunk.semantic_info.function_name}`);
      }
      if (chunk.semantic_info.class_name) {
        sections.push(`Class: ${chunk.semantic_info.class_name}`);
      }
      if (chunk.semantic_info.tags && chunk.semantic_info.tags.length > 0) {
        sections.push(`Tags: ${chunk.semantic_info.tags.join(', ')}`);
      }
    }
    sections.push(''); // Section delimiter

    // 3. STRUCTURE SECTION (domain identifiers)
    sections.push('[STRUCTURE]');

    if (metadata.constants.length > 0) {
      sections.push(`Constants: ${metadata.constants.join(' ')}`);
    }

    if (metadata.types.length > 0) {
      sections.push(`Types: ${metadata.types.join(' ')}`);
    }

    if (metadata.functions.length > 0) {
      sections.push(`Functions: ${metadata.functions.join(' ')}`);
    }

    if (metadata.classes.length > 0) {
      sections.push(`Classes: ${metadata.classes.join(' ')}`);
    }

    if (metadata.exports.length > 0) {
      sections.push(`Exports: ${metadata.exports.join(' ')}`);
    }

    sections.push(''); // Section delimiter

    // 4. KEYWORDS SECTION (domain vocabulary from identifiers)
    if (metadata.keywords.length > 0) {
      sections.push('[KEYWORDS]');
      sections.push(metadata.keywords.slice(0, 30).join(' '));
      sections.push(''); // Section delimiter
    }

    // 5. COMMENTS SECTION (natural language)
    if (metadata.comments.length > 0) {
      sections.push('[COMMENTS]');
      metadata.comments.slice(0, 3).forEach((comment: string) => {
        sections.push(comment);
      });
      sections.push(''); // Section delimiter
    }

    return sections.join('\n');
  }

  /**
   * Get metadata for vector store storage
   */
  getStorageMetadata(enrichedChunk: EnrichedCodeChunk): StorageMetadata {
    return {
      // Chunk identification
      chunk_id: enrichedChunk.id,
      file_path: enrichedChunk.file_path,
      start_line: enrichedChunk.start_line,
      end_line: enrichedChunk.end_line,

      // AST info
      chunk_type: enrichedChunk.type,
      chunking_method: enrichedChunk.chunkingMethod,

      // Semantic info from AST
      function_name: enrichedChunk.semantic_info?.function_name || '',
      class_name: enrichedChunk.semantic_info?.class_name || '',
      tags: enrichedChunk.semantic_info?.tags?.join(',') || '',

      // Extracted metadata (domain vocabulary)
      constants: enrichedChunk.metadata.constants.join(','),
      types: enrichedChunk.metadata.types.join(','),
      functions: enrichedChunk.metadata.functions.join(','),
      classes: enrichedChunk.metadata.classes.join(','),
      keywords: enrichedChunk.metadata.keywords.slice(0, 30).join(','),

      // Natural language
      description: enrichedChunk.metadata.description,

      // File context
      file_name: enrichedChunk.metadata.fileName,
      directory: enrichedChunk.metadata.directory,
      file_type: enrichedChunk.metadata.fileType,

      // Original content (for display)
      content: enrichedChunk.content,
    };
  }
}

/**
 * Example usage integrating with your existing chunking:
 *
 * ```typescript
 * import { chunkFile } from './chunking-selector';
 * import { ChunkMetadataEnricher } from './chunk-metadata-enricher';
 *
 * // Step 1: Your existing AST chunking
 * const chunks = await chunkFile(content, filePath, config);
 *
 * // Step 2: Enrich chunks with metadata
 * const enricher = new ChunkMetadataEnricher();
 * const enrichedChunks = enricher.enrichChunks(chunks);
 *
 * // Step 3: Embed the ENHANCED text (not raw code)
 * for (const chunk of enrichedChunks) {
 *   const embedding = await embedText(chunk.embeddingText);  // ← Rich text with vocabulary
 *   const metadata = enricher.getStorageMetadata(chunk);
 *
 *   await vectorStore.store({
 *     id: chunk.id,
 *     embedding,
 *     metadata,
 *   });
 * }
 * ```
 */
