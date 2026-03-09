/**
 * Incremental Indexer
 *
 * Detects file changes and only re-indexes modified/new files.
 * Avoids re-indexing entire repo on every sync.
 *
 * Strategy:
 * 1. Compute file hashes
 * 2. Compare with last indexed state
 * 3. Only index changed files
 * 4. Delete embeddings for removed files
 */

import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { IGNORE_PATTERNS } from './config';
import type { S3IndexStateStorage } from './storage/s3-index-state';

export interface FileState {
  filePath: string;
  hash: string;
  lastModified: number;
  indexed: boolean;
  chunkIds: string[]; // IDs of embeddings for this file
}

export interface IndexState {
  repoPath: string;
  lastIndexed: Date;
  files: Map<string, FileState>;
  totalChunks: number;
}

export interface IndexDiff {
  added: string[];      // New files
  modified: string[];   // Changed files
  deleted: string[];    // Removed files
  unchanged: string[];  // No changes
}

export class IncrementalIndexer {
  private stateFile: string;
  private repoName: string;
  private s3Storage?: S3IndexStateStorage;
  private stateCache?: IndexState; // In-memory cache to avoid repeated S3 downloads

  constructor(repoPath: string, s3Storage?: S3IndexStateStorage) {
    // Store state in aura project, not target repo, because:
    // 1. Target repo might be read-only or version controlled
    // 2. Indexing state is our metadata, not part of the target codebase
    // 3. Supports indexing multiple repos without polluting each one
    this.repoName = path.basename(repoPath);
    const auraProjectDir = path.join(process.cwd(), '.aura', 'index-states');
    this.stateFile = path.join(auraProjectDir, `${this.repoName}.json`);
    this.s3Storage = s3Storage;
  }

  /**
   * Compute hash of file content
   */
  private computeFileHash(content: string): string {
    return createHash('sha256').update(content).digest('hex');
  }

  /**
   * Load previous index state
   * Prioritizes S3 if configured, falls back to local file
   * Uses in-memory cache to avoid repeated downloads
   */
  async loadState(): Promise<IndexState | null> {
    // Return cached state if available
    if (this.stateCache) {
      return this.stateCache;
    }

    // Try S3 first if configured
    if (this.s3Storage) {
      try {
        const state = await this.s3Storage.downloadState(this.repoName);
        if (state) {
          console.log(`Loaded index state from S3 for ${this.repoName}`);
          this.stateCache = state; // Cache it
          return state;
        }
      } catch (error) {
        console.warn(`Failed to load state from S3, falling back to local:`, error);
      }
    }

    // Fall back to local file
    try {
      const stateJson = await fs.readFile(this.stateFile, 'utf-8');
      const parsed = JSON.parse(stateJson) as {
        repoPath: string;
        lastIndexed: string;
        files: Record<string, FileState>;
        totalChunks: number;
      };

      const state: IndexState = {
        repoPath: parsed.repoPath,
        lastIndexed: new Date(parsed.lastIndexed),
        files: new Map(Object.entries(parsed.files)),
        totalChunks: parsed.totalChunks,
      };

      this.stateCache = state;
      return state;
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
        console.warn(`No previous index state found at ${this.stateFile}. Starting fresh.`);
        return null;
      }
      console.warn(`Failed to load local state from ${this.stateFile}:`, error);
      return null;
    }
  }

  /**
   * Save current index state
   * Saves to S3 if configured, always saves locally as backup
   * Updates the cache
   */
  async saveState(state: IndexState): Promise<void> {
    // Update cache
    this.stateCache = state;

    // Save to S3 if configured
    if (this.s3Storage) {
      try {
        await this.s3Storage.uploadState(this.repoName, state);
        console.log(`Saved index state to S3 for ${this.repoName}`);
      } catch (error) {
        console.error(`Failed to save state to S3:`, error);
        // Continue to save locally even if S3 fails
      }
    }

    // Always save locally as backup
    const auraDir = path.dirname(this.stateFile);
    await fs.mkdir(auraDir, { recursive: true });

    // Convert Map to object for JSON serialization
    const stateToSave = {
      ...state,
      files: Object.fromEntries(state.files),
    };

    await fs.writeFile(
      this.stateFile,
      JSON.stringify(stateToSave, null, 2),
      'utf-8'
    );
  }

  /**
   * Scan repository and detect changes
   * If forceFullReindex is true, treats all files as "added" regardless of previous state
   */
  async detectChanges(repoPath: string, forceFullReindex = false): Promise<IndexDiff> {
    // Get current files
    const currentFiles = await this.scanFiles(repoPath);

    // Build current file states
    const currentFileStates = new Map<string, FileState>();
    for (const filePath of currentFiles) {
      try {
        const fullPath = path.join(repoPath, filePath);
        const content = await fs.readFile(fullPath, 'utf-8');
        const stats = await fs.stat(fullPath);

        const hash = this.computeFileHash(content);

        currentFileStates.set(filePath, {
          filePath,
          hash,
          lastModified: stats.mtimeMs,
          indexed: false,
          chunkIds: [],
        });
      } catch (error) {
        console.warn(`Failed to read file ${filePath}:`, error);
      }
    }

    // If force full reindex, return all as added
    if (forceFullReindex) {
      return {
        added: Array.from(currentFileStates.keys()),
        modified: [],
        deleted: [],
        unchanged: [],
      };
    }

    // Load previous state
    const previousState = await this.loadState();

    // Compare with previous state
    const added: string[] = [];
    const modified: string[] = [];
    const unchanged: string[] = [];
    const deleted: string[] = [];

    if (!previousState) {
      // First time indexing - all files are new
      return {
        added: Array.from(currentFileStates.keys()),
        modified: [],
        deleted: [],
        unchanged: [],
      };
    }

    // Check current files
    for (const [filePath, currentState] of currentFileStates) {
      const previousFile = previousState.files.get(filePath);

      if (!previousFile) {
        // New file
        added.push(filePath);
      } else if (previousFile.hash !== currentState.hash) {
        // File modified
        modified.push(filePath);
      } else {
        // File unchanged
        unchanged.push(filePath);
      }
    }

    // Check for deleted files
    for (const filePath of previousState.files.keys()) {
      if (!currentFileStates.has(filePath)) {
        deleted.push(filePath);
      }
    }

    return {
      added,
      modified,
      deleted,
      unchanged,
    };
  }

  /**
   * Scan all text files (exclude binary/ignored extensions)
   */
  private async scanFiles(repoPath: string): Promise<string[]> {
    const files: string[] = [];
    await this.scanDirectory(repoPath, repoPath, files);
    return files;
  }

  /**
   * Recursively scan directory
   */
  private async scanDirectory(
    baseDir: string,
    currentDir: string,
    files: string[]
  ): Promise<void> {
    try {
      const entries = await fs.readdir(currentDir, { withFileTypes: true });

      for (const entry of entries) {
        if (this.shouldIgnore(entry.name)) continue;

        const fullPath = path.join(currentDir, entry.name);
        const relativePath = path.relative(baseDir, fullPath);

        if (entry.isDirectory()) {
          await this.scanDirectory(baseDir, fullPath, files);
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name);
          // Include file unless it's in the ignored list
          if (!IGNORE_PATTERNS.extensions.includes(ext) && !IGNORE_PATTERNS.files.includes(entry.name)) {
            files.push(relativePath);
          }
        }
      }
    } catch (error) {
      console.warn(`Failed to scan directory ${currentDir}:`, error);
    }
  }

  /**
   * Check if file/directory should be ignored
   */
  private shouldIgnore(name: string): boolean {
    return IGNORE_PATTERNS.directories.includes(name) || name.startsWith('.');
  }

  /**
   * Update file state after indexing (in memory only, does not save)
   * Call flushState() to persist changes to disk/S3
   */
  async updateFileState(
    repoPath: string,
    filePath: string,
    chunkIds: string[]
  ): Promise<void> {
    // Get or create state (uses cache if available)
    const state = await this.loadState() || {
      repoPath,
      lastIndexed: new Date(),
      files: new Map(),
      totalChunks: 0,
    };

    // Update cache with state if it wasn't cached
    if (!this.stateCache) {
      this.stateCache = state;
    }

    const fullPath = path.join(repoPath, filePath);
    const content = await fs.readFile(fullPath, 'utf-8');
    const stats = await fs.stat(fullPath);
    const hash = this.computeFileHash(content);

    state.files.set(filePath, {
      filePath,
      hash,
      lastModified: stats.mtimeMs,
      indexed: true,
      chunkIds,
    });

    state.totalChunks += chunkIds.length;
    state.lastIndexed = new Date();

    // Update cache but DON'T save yet (wait for flushState)
    this.stateCache = state;
  }

  /**
   * Flush cached state to disk and S3
   * Call this after all file updates are complete
   */
  async flushState(): Promise<void> {
    if (this.stateCache) {
      await this.saveState(this.stateCache);
    }
  }

  /**
   * Clear the in-memory cache
   * Useful when starting a new sync operation
   */
  clearCache(): void {
    this.stateCache = undefined;
  }

  /**
   * Mark file as deleted (in memory only, does not save)
   * Call flushState() to persist changes to disk/S3
   */
  async markFileDeleted(repoPath: string, filePath: string): Promise<string[]> {
    const state = await this.loadState();
    if (!state) return [];

    const fileState = state.files.get(filePath);
    if (!fileState) return [];

    const chunkIds = fileState.chunkIds;

    // Remove from state
    state.files.delete(filePath);
    state.totalChunks -= chunkIds.length;
    state.lastIndexed = new Date();

    // Update cache but DON'T save yet (wait for flushState)
    this.stateCache = state;

    return chunkIds;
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
    const state = await this.loadState();

    if (!state) {
      return {
        totalFiles: 0,
        indexedFiles: 0,
        totalChunks: 0,
        lastIndexed: null,
      };
    }

    const indexedFiles = Array.from(state.files.values()).filter(f => f.indexed).length;

    return {
      totalFiles: state.files.size,
      indexedFiles,
      totalChunks: state.totalChunks,
      lastIndexed: state.lastIndexed,
    };
  }
}
