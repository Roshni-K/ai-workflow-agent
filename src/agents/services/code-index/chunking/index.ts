/**
 * Chunking Module
 * Exports chunking functionality for code indexing
 */

export { chunkFile, isASTSupported } from './selector';
export { chunkCodeWithTreeSitter, canParseWithTreeSitter } from './strategies/tree-sitter-chunker';
export { chunkSvelteWithAST } from './strategies/svelte-chunker';
export { chunkAstroWithAST } from './strategies/astro-chunker';
export { chunkWithTextSplitter } from './strategies/text-splitter-chunker';

export type { ChunkConfig, ChunkerFunction } from './types';
export { DEFAULT_CHUNK_CONFIG } from './types';
export { SVELTE_EXTENSIONS, ASTRO_EXTENSIONS } from './constants';
