/**
 * Code Index Module
 * Central exports for code indexing, chunking, and vector storage
 */

// Main orchestrator
export { IndexOrchestrator } from './orchestrator';
export type { IndexingStats } from './orchestrator';

// Incremental tracking
export { IncrementalIndexer } from './incremental-tracker';
export type { IndexDiff, IndexState, FileState } from './incremental-tracker';

// Chunking
export * from './chunking/index';

// Enrichment
export { ChunkMetadataEnricher } from './enrichment/metadata-enricher';
export type { EnrichedCodeChunk } from './enrichment/metadata-enricher';

// Storage
export { VertexVectorStore } from './storage/vector-store';
export type { VectorStoreEntry, DatapointMetadata } from './storage/vector-store';

// S3 Index State Storage
export { S3IndexStateStorage, createS3IndexStateStorage } from './storage/s3-index-state';

// Embeddings
export { VertexEmbeddingService } from './embeddings/embedding-service';
