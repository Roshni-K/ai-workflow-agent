/**
 * Index Orchestrator
 *
 * Integrates all indexing components:
 * 1. IncrementalIndexer (detect changes)
 * 2. AST-based chunking (your existing logic)
 * 3. MetadataExtractor (extract identifiers)
 * 4. EmbeddingEnhancer (enrich embedding text)
 * 5. Vector DB storage
 *
 * Usage:
 * ```typescript
 * const orchestrator = new IndexOrchestrator(repoPath, vectorStore);
 * await orchestrator.syncRepository();
 * ```
 */

import { promises as fs } from 'fs';
import path from 'path';
import { IncrementalIndexer } from './incremental-tracker';
import { ChunkMetadataEnricher, type EnrichedCodeChunk } from './enrichment/metadata-enricher';
import type { IndexDiff } from './incremental-tracker';
import type { CodeChunk } from './chunking/types';
import { chunkFile } from './chunking/selector';
import { getJobTracker } from '@/lib/index-job-tracker';
import type { S3IndexStateStorage } from './storage/s3-index-state';

interface ChunkMetadata {
  chunk_id: string;
  file_path: string;
  start_line: number;
  end_line: number;
  chunk_type: string;
  chunking_method: string;
  function_name?: string;
  class_name?: string;
  tags?: string;
  constants?: string;
  types?: string;
  functions?: string;
  classes?: string;
  keywords?: string;
  description?: string;
  file_name?: string;
  directory?: string;
  file_type?: string;
  content: string;
  repository?: string;
  [key: string]: string | number | undefined;
}

interface VectorStore {
  store(entry: {
    id: string;
    embedding: number[];
    metadata: ChunkMetadata;
  }): Promise<string>;  // Returns the actual stored ID
  deleteMany(ids: string[]): Promise<void>;
}

interface EmbeddingService {
  embed(text: string): Promise<number[]>;
}

export interface IndexingStats {
  totalFiles: number;
  filesIndexed: number;
  chunksCreated: number;
  duration: number;
  added: number;
  modified: number;
  deleted: number;
  unchanged: number;
}

export class IndexOrchestrator {
  private repoPath: string;
  private repoName: string;
  private incrementalIndexer: IncrementalIndexer;
  private chunkEnricher: ChunkMetadataEnricher;
  private vectorStore: VectorStore;
  private embeddingService: EmbeddingService;
  private jobId?: string;
  private s3Storage?: S3IndexStateStorage;

  constructor(
    repoPath: string,
    vectorStore: VectorStore,
    embeddingService: EmbeddingService,
    jobId?: string,
    s3Storage?: S3IndexStateStorage
  ) {
    this.repoPath = repoPath;
    // Extract repository name from path (last directory name)
    this.repoName = path.basename(repoPath);
    this.vectorStore = vectorStore;
    this.embeddingService = embeddingService;
    this.s3Storage = s3Storage;
    this.incrementalIndexer = new IncrementalIndexer(repoPath, s3Storage);
    this.chunkEnricher = new ChunkMetadataEnricher();
    this.jobId = jobId;
  }

  /**
   * Emit progress event to job tracker
   */
  private emitProgress(type: 'file_start' | 'file_complete' | 'embedding_stored' | 'info', message: string, data?: Record<string, unknown>) {
    if (this.jobId) {
      getJobTracker().addProgressEvent(this.jobId, { type, message, data });
    }
  }

  /**
   * Main entry point: Sync repository incrementally
   */
  async syncRepository(forceFullReindex = false): Promise<IndexingStats> {
    const startTime = Date.now();

    console.log('🔍 Detecting changes in repository...');

    // Clear cache to ensure fresh download from S3
    this.incrementalIndexer.clearCache();

    // STEP 1: Detect what changed (incremental or full) - downloads from S3 once
    const diff = await this.incrementalIndexer.detectChanges(this.repoPath, forceFullReindex);

    this.logDiff(diff);

    // STEP 2: Process added/modified files (updates in memory only)
    const filesToIndex = [...diff.added, ...diff.modified];
    let totalChunks = 0;

    for (const filePath of filesToIndex) {
      try {
        console.log(`\n📄 Processing: ${filePath}`);
        this.emitProgress('file_start', `📄 Processing: ${filePath}`, { filePath });
        const chunksIndexed = await this.indexFile(filePath);
        totalChunks += chunksIndexed;
        this.emitProgress('file_complete', `  └─ Stored ${chunksIndexed} chunks for ${path.basename(filePath)}`, { filePath, chunksIndexed });
      } catch (error) {
        console.error(`❌ Failed to index ${filePath}:`, error);
      }
    }

    // STEP 3: Delete embeddings for removed files
    for (const deletedFile of diff.deleted) {
      try {
        console.log(`\n🗑️  Removing: ${deletedFile}`);
        this.emitProgress('info', `🗑️  Removing: ${deletedFile}`, { filePath: deletedFile });
        await this.removeFile(deletedFile);
      } catch (error) {
        console.error(`❌ Failed to remove ${deletedFile}:`, error);
      }
    }

    // STEP 4: Flush all state changes to S3/disk in one operation
    console.log('\n💾 Saving index state...');
    await this.incrementalIndexer.flushState();
    console.log('✅ Index state saved');

    const duration = Date.now() - startTime;

    const stats: IndexingStats = {
      totalFiles: filesToIndex.length + diff.deleted.length,
      filesIndexed: filesToIndex.length,
      chunksCreated: totalChunks,
      duration,
      added: diff.added.length,
      modified: diff.modified.length,
      deleted: diff.deleted.length,
      unchanged: diff.unchanged.length,
    };

    this.logStats(stats);

    return stats;
  }

  /**
   * Index a single file
   */
  private async indexFile(relativeFilePath: string): Promise<number> {
    const fullPath = path.join(this.repoPath, relativeFilePath);

    // Read file content
    const content = await fs.readFile(fullPath, 'utf-8');

    // STEP 1: Chunk file and enrich with metadata
    // chunkFile already enriches chunks with metadata via ChunkMetadataEnricher
    console.log(`  ├─ File size: ${content.length} bytes`);
    const enrichedChunks = await this.chunkFile(content, relativeFilePath);

    console.log(`  ├─ Created ${enrichedChunks.length} chunks`);

    // STEP 2: Embed and store each chunk
    const chunkIds: string[] = [];

    for (const enrichedChunk of enrichedChunks) {
      // enrichedChunk already has embeddingText from ChunkMetadataEnricher
      const embeddingText = enrichedChunk.embeddingText;

      // Call embedding API
      const embedding = await this.embeddingService.embed(embeddingText);

      // Get metadata for storage from ChunkMetadataEnricher
      const metadata = this.chunkEnricher.getStorageMetadata(enrichedChunk);

      // Add repository name to metadata
      metadata.repository = this.repoName;

      // Store in vector DB (generates content-based ID and returns it)
      const actualStoredId = await this.vectorStore.store({
        id: enrichedChunk.id,
        embedding,
        metadata,
      });

      // Track the actual content-based ID for incremental indexing
      chunkIds.push(actualStoredId);

      // Emit progress for each embedding stored
      this.emitProgress('embedding_stored', `✅ Stored 1 embedding`, {
        chunkId: actualStoredId,
        filePath: relativeFilePath
      });
    }

    console.log(`  └─ Stored ${chunkIds.length} embeddings`);

    // STEP 3: Update incremental index state
    await this.incrementalIndexer.updateFileState(
      this.repoPath,
      relativeFilePath,
      chunkIds
    );

    return enrichedChunks.length;
  }

  /**
   * Remove deleted file from index
   */
  private async removeFile(relativeFilePath: string): Promise<void> {
    // Get chunk IDs to delete
    const chunkIds = await this.incrementalIndexer.markFileDeleted(
      this.repoPath,
      relativeFilePath
    );

    if (chunkIds.length > 0) {
      // Delete from vector store
      await this.vectorStore.deleteMany(chunkIds);
      console.log(`  └─ Removed ${chunkIds.length} embeddings`);
    }
  }

  /**
   * Chunk file using configured chunking strategy
   *
   * Uses AST-based chunking for TypeScript, Svelte, and Astro files
   * Falls back to line-based chunking for unsupported file types
   *
   * Returns enriched chunks with metadata for embedding
   */
  private async chunkFile(
    content: string,
    relativeFilePath: string
  ): Promise<EnrichedCodeChunk[]> {
    let astChunks: CodeChunk[] | null = null;

    try {
      const config = {
        maxChunkSize: 3000,
        overlapLines: 15,
        minChunkSize: 100,
      };

      // Chunk file (automatically selects appropriate chunker)
      astChunks = await chunkFile(content, relativeFilePath, config);
      console.log(`    ├─ Chunked into ${astChunks.length} chunks`);
    } catch (error) {
      console.warn(`    ⚠️  Chunking failed, creating fallback chunk:`, error);
      // Create single fallback chunk
      astChunks = [{
        id: `${relativeFilePath}_fallback`,
        content,
        file_path: relativeFilePath,
        start_line: 1,
        end_line: content.split('\n').length,
        type: 'constant' as const,
        chunkingMethod: 'line-based' as const,
        semantic_info: { tags: ['fallback'] },
      }];
    }

    // Enrich chunks with metadata
    const enrichedChunks = this.chunkEnricher.enrichChunks(astChunks);
    console.log(`    ├─ Enriched with domain metadata`);

    // Return enriched chunks (they have embeddingText and metadata ready)
    return enrichedChunks;
  }

  /**
   * Get indexing statistics
   */
  async getStats(): Promise<{
    totalFiles: number;
    indexedFiles: number;
    totalChunks: number;
    lastIndexed: Date | null;
  }> {
    return this.incrementalIndexer.getStats();
  }

  /**
   * Force full re-index with vector DB cleanup
   * - Deletes all existing embeddings from vector DB
   * - Preserves old state (for recovery if interrupted)
   * - Re-indexes all files from scratch
   * - Replaces state with new complete state on success
   */
  async forceFullReindex(): Promise<IndexingStats> {
    console.log('⚠️  Force re-indexing entire repository...');
    console.log('🗑️  Step 1: Cleaning vector DB');

    // Delete all existing embeddings from vector DB
    // (preserves old state for recovery if interrupted)
    await this.cleanIndex();

    console.log('📊 Step 2: Re-indexing all files');

    // Run sync with forceFullReindex flag (treats everything as "added")
    // On successful completion, new state replaces old state in S3/local
    return this.syncRepository(true);
  }

  /**
   * Clean entire index - deletes all embeddings from vector DB
   * DOES NOT clear state files (local or S3) - state will be rebuilt during reindex
   * This ensures interrupted reindexing doesn't lose the previous state
   */
  async cleanIndex(): Promise<{ deletedChunks: number }> {
    console.log('🧹 Cleaning vector DB embeddings...');

    const state = await this.incrementalIndexer.loadState();

    if (!state) {
      console.log('  No index state found - nothing to clean');
      return { deletedChunks: 0 };
    }

    // Collect all chunk IDs from all files
    const allChunkIds: string[] = [];
    for (const fileState of state.files.values()) {
      allChunkIds.push(...fileState.chunkIds);
    }

    console.log(`  Found ${allChunkIds.length} chunks to delete from vector DB`);

    // Delete from vector store (best-effort, may not be supported by API)
    if (allChunkIds.length > 0) {
      await this.vectorStore.deleteMany(allChunkIds);
    }

    // Clear the in-memory cache so next sync starts fresh
    // This forces detectChanges() to treat all files as "added"
    // But we DON'T save this empty state - if reindex is interrupted,
    // the old state remains intact in S3/local for recovery
    this.incrementalIndexer.clearCache();

    console.log('✅ Vector DB cleaned (old state preserved for recovery)');

    return { deletedChunks: allChunkIds.length };
  }

  // Helper methods

  private logDiff(diff: IndexDiff): void {
    console.log('\n📊 Change Detection Results:');
    console.log(`  ✨ Added:     ${diff.added.length} files`);
    console.log(`  📝 Modified:  ${diff.modified.length} files`);
    console.log(`  🗑️  Deleted:   ${diff.deleted.length} files`);
    console.log(`  ✅ Unchanged: ${diff.unchanged.length} files`);

    const totalToProcess = diff.added.length + diff.modified.length;
    if (totalToProcess === 0) {
      console.log('\n✨ Repository is up to date! No indexing needed.');
    }
  }

  private logStats(stats: IndexingStats): void {
    console.log('\n' + '='.repeat(50));
    console.log('✅ Indexing Complete!');
    console.log('='.repeat(50));
    console.log(`📊 Files Processed:  ${stats.filesIndexed}`);
    console.log(`📦 Chunks Created:   ${stats.chunksCreated}`);
    console.log(`⏱️  Duration:         ${(stats.duration / 1000).toFixed(2)}s`);
    console.log('='.repeat(50));
  }
}

/**
 * Example usage:
 *
 * ```typescript
 * import { IndexOrchestrator } from './index-orchestrator';
 * import { createVertexAIVectorStore } from './vector-store';
 * import { createEmbeddingService } from './embedding-service';
 *
 * const vectorStore = createVertexAIVectorStore();
 * const embeddingService = createEmbeddingService();
 *
 * const orchestrator = new IndexOrchestrator(
 *   '/path/to/mithril',
 *   vectorStore,
 *   embeddingService
 * );
 *
 * // Incremental sync (only indexes changed files)
 * await orchestrator.syncRepository();
 *
 * // Force full re-index
 * await orchestrator.forceFullReindex();
 *
 * // Get stats
 * const stats = await orchestrator.getStats();
 * console.log(`Indexed ${stats.indexedFiles} files, ${stats.totalChunks} chunks`);
 * ```
 */
