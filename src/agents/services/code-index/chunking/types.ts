/**
 * Chunking Types
 *
 * Shared types for all chunking strategies
 */

export interface CodeChunk {
  id: string;
  content: string;
  file_path: string;
  start_line: number;
  end_line: number;
  type: 'constant' | 'function' | 'class' | 'interface' | 'type' | 'module' | 'import' | 'comment';
  chunkingMethod: 'ast-based' | 'line-based' | 'smart-ast' | 'AST';
  semantic_info?: {
    function_name?: string;
    class_name?: string;
    component_name?: string;
    tags?: string[];
    exports?: string[];
    references?: string[];
  };
}

export interface ChunkConfig {
  maxChunkSize: number;      // Maximum characters per chunk
  overlapLines: number;       // Lines to overlap between chunks
  minChunkSize: number;       // Minimum chunk size to avoid tiny chunks
}

export interface ChunkerFunction {
  (content: string, filePath: string, config: ChunkConfig): Promise<CodeChunk[]>;
}

export const DEFAULT_CHUNK_CONFIG: ChunkConfig = {
  maxChunkSize: 3000,         // ~1500 tokens
  overlapLines: 15,            // Context overlap
  minChunkSize: 100,          // Avoid tiny chunks
};
