# Code Indexing and Retrieval System

## Overview

This document describes Aura's **Code Indexing and Retrieval System** - how source code is transformed into searchable semantic embeddings and retrieved for AI-powered code assistance.

The system consists of two main components:
1. **Indexing Pipeline**: Transforms source code into semantically rich vector embeddings
2. **Retrieval System**: Searches indexed code using natural language queries

### Recent Improvements (2025-11-05)

✨ **Universal Multi-Language Support**
- Migrated from TypeScript Compiler API to **tree-sitter** for universal AST parsing
- Now supports TypeScript, JavaScript, Python (easily extensible to more languages)

✨ **Intelligent Document Parsing**
- Added **RecursiveCharacterTextSplitter** from LangChain for non-code files
- Properly handles markdown, docs, configs, and CSS files
- Respects document structure instead of naive line-based splitting

✨ **Automatic File Type Handling**
- Replaced extension whitelist with **blacklist filtering**
- Automatically indexes all text files without manual configuration
- Excludes binary files, lock files, and build artifacts

✨ **Improved Metadata Extraction**
- **Tree-sitter AST traversal** for accurate semantic information
- Automatic fallback to regex for unsupported languages
- More reliable extraction of functions, classes, types, and imports

---

## Table of Contents

- [1. Indexing Pipeline](#1-indexing-pipeline)
  - [1.1 Architecture Overview](#11-architecture-overview)
  - [1.2 Chunking Strategies](#12-chunking-strategies)
  - [1.3 Metadata Enrichment](#13-metadata-enrichment)
  - [1.4 Embedding Generation](#14-embedding-generation)
  - [1.5 Vector Storage](#15-vector-storage)
  - [1.6 Incremental Indexing](#16-incremental-indexing)
- [2. Retrieval System](#2-retrieval-system)
  - [2.1 Architecture](#21-architecture)
  - [2.2 Search Flow](#22-search-flow)
  - [2.3 LangChain Integration](#23-langchain-integration)
- [3. Configuration](#3-configuration)
- [4. Usage Examples](#4-usage-examples)
- [5. Key Files Reference](#5-key-files-reference)

---

## 1. Indexing Pipeline

### 1.1 Architecture Overview

The indexing pipeline transforms source code into semantically rich embeddings optimized for code retrieval:

```
Source Files
    ↓
File Selection & Change Detection (Incremental Indexer)
    ↓
Smart AST-Based Chunking (TypeScript Compiler API / Custom Parsers)
    ↓
Metadata Extraction (Identifiers, Keywords, Comments)
    ↓
Embedding Text Generation (Code + Enriched Context)
    ↓
Vector Embedding (Vertex AI text-embedding-005)
    ↓
Vector Storage (Vertex AI Vector Search)
```

**Key Components:**
- **IndexOrchestrator** (src/services/code-index/orchestrator.ts) - Main coordinator
- **IncrementalIndexer** (src/services/code-index/incremental-tracker.ts) - Change detection
- **Chunking Strategies** (src/services/code-index/chunking/) - AST-based code splitting
- **ChunkMetadataEnricher** (src/services/code-index/enrichment/metadata-enricher.ts) - Metadata extraction
- **VertexEmbeddingService** (src/services/code-index/storage/embedding-service.ts) - Embedding generation
- **VertexVectorStore** (src/services/code-index/storage/vector-store.ts) - Vector storage

### 1.2 Chunking Strategies

The system uses **multi-tier intelligent chunking** that automatically selects the best parsing strategy for each file type.

#### Three-Tier Chunking Strategy

1. **Specialized Framework Parsers** (Svelte, Astro)
2. **Tree-sitter Universal Parser** (TypeScript, JavaScript, Python)
3. **RecursiveCharacterTextSplitter** (Markdown, docs, configs, CSS)

#### Supported File Types

| File Type | Extensions | Strategy | Parser |
|-----------|------------|----------|--------|
| **Svelte** | `.svelte` | Component-aware AST | Custom Svelte parser |
| **Astro** | `.astro` | Component-aware AST | Custom Astro parser |
| **TypeScript** | `.ts`, `.tsx`, `.mts`, `.cts` | AST-based | Tree-sitter TypeScript |
| **JavaScript** | `.js`, `.jsx`, `.mjs`, `.cjs` | AST-based | Tree-sitter JavaScript |
| **Python** | `.py` | AST-based | Tree-sitter Python |
| **Markdown/Docs** | `.md`, `.txt`, `.rst` | Document-aware | RecursiveCharacterTextSplitter |
| **Config Files** | `.json`, `.yaml`, `.yml`, `.toml` | Document-aware | RecursiveCharacterTextSplitter |
| **Styles** | `.css` | Document-aware | RecursiveCharacterTextSplitter |
| **Other Text Files** | All non-binary files | Document-aware | RecursiveCharacterTextSplitter |

#### Tree-sitter Code Chunking

**Implementation:** src/services/code-index/chunking/strategies/tree-sitter-chunker.ts

The tree-sitter chunker provides **universal AST-based parsing** for multiple programming languages:

**Supported Languages:**
- TypeScript/TSX
- JavaScript/JSX
- Python
- (Extensible to more languages via tree-sitter grammars)

**Process:**
1. Parse source code into AST using tree-sitter
2. Identify semantic node types (functions, classes, interfaces, etc.)
3. Create chunks for each semantic unit:
   - Function declarations/expressions
   - Class declarations
   - Interface declarations (TypeScript)
   - Type aliases (TypeScript)
   - Method definitions
   - Variable declarations with significant content

**Chunk Metadata Captured:**
- **Chunk type**: `function`, `class`, `interface`, `type`, `constant`
- **Semantic info**: Function names, class names, extracted from AST
- **Location**: Start line, end line, start byte, end byte
- **Content**: Original source code text
- **Tags**: Language-specific tags (e.g., 'typescript', 'async', 'export')

**Example:**

```typescript
// Input file
import { foo } from './foo';
import { bar } from './bar';

export class UserService {
  async getUser(id: string): Promise<User> {
    // implementation
  }
}

export const DEFAULT_TIMEOUT = 5000;
```

**Results in 2 chunks:**

1. **Class chunk** (lines 4-8)
   - Type: `class`
   - Class name: `UserService`
   - Tags: `['typescript', 'class', 'export']`

2. **Constant chunk** (line 10)
   - Type: `constant`
   - Tags: `['typescript', 'constant', 'export']`

#### RecursiveCharacterTextSplitter Chunking

**Implementation:** src/services/code-index/chunking/strategies/text-splitter-chunker.ts

For files that don't benefit from AST parsing (markdown, docs, configs), we use **LangChain's RecursiveCharacterTextSplitter**:

**Why RecursiveCharacterTextSplitter?**
- **Respects document structure**: Splits on paragraphs, then lines, then words
- **Smart separators**: Uses `\n\n`, `\n`, space, character in that order
- **Built-in overlap**: Maintains context between chunks
- **Industry standard**: Standard approach for RAG systems

**Ideal For:**
- Markdown files (`.md`) - Respects headers and sections
- Documentation (`.txt`, `.rst`)
- Configuration files (`.json`, `.yaml`, `.toml`)
- Style sheets (`.css`)
- Any text files without code structure

**Process:**
1. Create RecursiveCharacterTextSplitter with configurable size and overlap
2. Split text respecting natural boundaries
3. Track line numbers for each chunk
4. Generate content-based chunk IDs

**Example - Markdown File:**
```markdown
# Authentication System

This document describes our authentication flow.

## JWT Tokens
We use JWT tokens for stateless authentication...

## Refresh Tokens
Refresh tokens are stored securely...
```

**Results in chunks split by headers**, preserving document structure.

#### Chunking Configuration

```typescript
{
  maxChunkSize: 3000,      // Max characters per chunk (~1500 tokens)
  overlapLines: 15,         // Lines of overlap between chunks (currently unused)
  minChunkSize: 100,        // Minimum chunk size
}
```

**Note:** The current implementation creates semantic chunks based on AST boundaries rather than size-based splitting. The `maxChunkSize` and `overlapLines` parameters are defined but not actively enforced during AST chunking.

#### Chunk Selection Logic

**Implementation:** src/services/code-index/chunking/selector.ts

The `chunkFile()` function automatically selects the appropriate chunker with intelligent fallback:

```typescript
async function chunkFile(content: string, filePath: string): Promise<CodeChunk[]> {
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
    } catch (error) {
      console.warn(`Tree-sitter parsing failed for ${filePath}, falling back to text splitter`);
      // Fallback on tree-sitter parsing failure
    }
  }

  // 3. RecursiveCharacterTextSplitter for everything else
  // - Markdown, docs, text files
  // - Config files (JSON, YAML, TOML)
  // - Style sheets (CSS)
  // - Any other text files
  return chunkWithTextSplitter(content, filePath, config);
}
```

**Fallback Strategy:**
- **Specialized → Tree-sitter → Text Splitter**
- Graceful degradation ensures all files are indexed
- Text splitter handles any file type tree-sitter can't parse

### 1.3 Metadata Enrichment

**Implementation:**
- src/services/code-index/enrichment/metadata-enricher.ts (Main enricher)
- src/services/code-index/enrichment/tree-sitter-metadata.ts (AST-based extraction)

The `ChunkMetadataEnricher` transforms raw code chunks into semantically rich representations optimized for embedding, using **tree-sitter AST-based metadata extraction** for supported languages.

#### Why Enrichment Matters

**Problem:** Raw code embeddings lack semantic context
- Variable names like `getUserData` appear as single tokens
- Domain concepts are hidden in camelCase/PascalCase identifiers
- Comments provide natural language descriptions but aren't emphasized
- File structure and relationships aren't explicit

**Solution:** Extract and format domain vocabulary explicitly using AST traversal

#### Metadata Extraction Methods

**Tree-sitter AST-based Extraction (Preferred):**
- Parses code into AST using tree-sitter
- Traverses AST nodes to extract semantic information
- More accurate than regex-based approaches
- Supports TypeScript, JavaScript, Python
- Automatic fallback to regex for unsupported languages

**Regex-based Extraction (Fallback):**
- Pattern matching for languages without tree-sitter support
- Still effective for basic metadata extraction
- Used for markdown, CSS, and other non-code files

#### Extracted Metadata

**From Code Structure (via Tree-sitter AST):**
- Constants, types, functions, classes
- Import/export statements
- Function parameters and return types
- File path, directory, file type

**From Identifiers (Domain Vocabulary):**
- Keywords extracted by splitting identifiers:
  - `getUserData` → `['get', 'user', 'data']`
  - `AuthenticationService` → `['authentication', 'service']`
- Comments and documentation
- Natural language descriptions

**From AST (Semantic Info):**
- Function names, class names
- Tags (async, export, typescript, etc.)

#### Embedding Text Generation

Each chunk is converted into **rich text** for embedding (not just raw code):

**Template:**

```
[CODE]
{actual source code}

[CONTEXT]
File: src/services/user/user-service.ts
Type: class
Lines: 10-50
Class: UserService
Tags: typescript, class, export

[STRUCTURE]
Constants: MAX_RETRIES DEFAULT_TIMEOUT
Types: UserOptions UserResult
Functions: getUser createUser deleteUser
Exports: UserService

[KEYWORDS]
user service get create delete max retries default timeout options result

[COMMENTS]
// User service for managing user data
// Handles CRUD operations with retry logic
```

**Key Benefits:**
1. **Domain vocabulary** helps match queries like "user authentication service"
2. **Comments** provide natural language context
3. **Structure metadata** enables understanding of code organization
4. **File context** helps with location-based queries

#### Enrichment Process

```typescript
class ChunkMetadataEnricher {
  enrichChunk(chunk: CodeChunk): EnrichedCodeChunk {
    // 1. Extract metadata
    const metadata = this.metadataExtractor.extractMetadata(
      chunk.content,
      chunk.file_path,
      chunk.start_line,
      chunk.end_line
    );

    // 2. Build rich embedding text
    const embeddingText = this.buildEmbeddingText(chunk, metadata);

    // 3. Return enriched chunk
    return {
      ...chunk,
      metadata: {
        constants: ['MAX_RETRIES', 'DEFAULT_TIMEOUT'],
        types: ['UserOptions', 'UserResult'],
        functions: ['getUser', 'createUser'],
        classes: ['UserService'],
        keywords: ['user', 'service', 'get', 'create', ...],
        comments: ['// User service for managing...'],
        description: 'User service for managing user data',
        fileName: 'user-service.ts',
        directory: 'src/services/user',
        fileType: 'typescript',
      },
      embeddingText,  // Rich text for embedding
    };
  }
}
```

### 1.4 Embedding Generation

**Implementation:** src/services/code-index/storage/embedding-service.ts

**Model:** Vertex AI `text-embedding-005`
- **Dimensions:** 768
- **Input:** Enriched text (not raw code)
- **Output:** Dense vector embedding

**API Call:**

```typescript
POST https://{location}-aiplatform.googleapis.com/v1/projects/{project}/locations/{location}/publishers/google/models/text-embedding-005:predict

Body: {
  instances: [{
    content: enrichedChunk.embeddingText  // Rich text with metadata
  }]
}

Response: {
  predictions: [{
    embeddings: {
      values: [0.123, -0.456, ...]  // 768-dimensional vector
    }
  }]
}
```

### 1.5 Vector Storage

**Implementation:** src/services/code-index/storage/vector-store.ts

**Backend:** Vertex AI Vector Search

#### Content-Based IDs

The system uses **content-based IDs** (MD5 hash of content) instead of line-based IDs:

```typescript
function generateContentBasedId(content: string, filePath: string): string {
  const hash = crypto.createHash('md5').update(content).digest('hex');
  return `${filePath}:${hash}`;
}
```

**Why content-based IDs?**
- Line numbers change when code is modified
- Content hashing ensures same code → same ID
- Enables reliable incremental indexing (detect actual content changes)

#### Storage Schema

```typescript
interface VectorDatapoint {
  datapointId: string;          // Content-based ID
  featureVector: number[];       // 768-dim embedding
  embeddingMetadata: {
    // Identification
    chunk_id: string,
    file_path: string,
    start_line: number,
    end_line: number,

    // Code structure
    chunk_type: 'function' | 'class' | 'interface' | ...,
    chunking_method: 'AST' | 'line-based',
    function_name: string,
    class_name: string,
    tags: string,              // comma-separated

    // Domain vocabulary
    constants: string,          // comma-separated
    types: string,
    functions: string,
    classes: string,
    keywords: string,           // comma-separated

    // Context
    description: string,
    file_name: string,
    directory: string,
    file_type: string,

    // Original content
    content: string,
    repository: string,
  }
}
```

#### API Operations

**Upsert Datapoints:**

```typescript
POST https://{location}-aiplatform.googleapis.com/v1/projects/{project}/locations/{location}/indexes/{indexId}:upsertDatapoints

Body: {
  datapoints: [{
    datapointId: "src/foo.ts:a3b2c1d4",
    featureVector: [0.123, -0.456, ...],
    embeddingMetadata: { ... }
  }]
}
```

**Remove Datapoints:**

```typescript
POST https://{location}-aiplatform.googleapis.com/v1/projects/{project}/locations/{location}/indexes/{indexId}:removeDatapoints

Body: {
  datapointIds: ["src/foo.ts:a3b2c1d4", "src/bar.ts:e5f6g7h8"]
}
```

### 1.6 Incremental Indexing

**Implementation:** src/services/code-index/incremental-tracker.ts

The system tracks file changes to avoid re-indexing unchanged code.

#### State Tracking

**Location:** `.aura-index/index-state.json`

```typescript
interface IndexState {
  files: Map<string, FileState>;
  totalChunks: number;
  lastIndexed: Date;
}

interface FileState {
  path: string;
  contentHash: string;      // MD5 of file content
  chunkIds: string[];       // Content-based IDs of stored chunks
  lastModified: Date;
}
```

#### Change Detection Process

```typescript
async detectChanges(repoPath: string): Promise<IndexDiff> {
  // 1. Scan current files
  const currentFiles = await scanDirectory(repoPath);

  // 2. Load previous state
  const previousState = await loadState();

  // 3. Compute MD5 hash for each current file
  for (const file of currentFiles) {
    const content = await fs.readFile(file, 'utf-8');
    const hash = crypto.createHash('md5').update(content).digest('hex');
    currentHashes.set(file, hash);
  }

  // 4. Compare with previous state
  return {
    added: [],      // New files not in previous state
    modified: [],   // Files with different content hash
    deleted: [],    // Files in previous state but not current
    unchanged: [],  // Files with same content hash
  };
}
```

#### Incremental Sync Flow

```typescript
// IndexOrchestrator.syncRepository()

async syncRepository(): Promise<IndexingStats> {
  // 1. Detect changes
  const diff = await incrementalIndexer.detectChanges(repoPath);

  // 2. Index added/modified files
  for (const file of [...diff.added, ...diff.modified]) {
    const chunks = await indexFile(file);
    // chunks are stored with content-based IDs
  }

  // 3. Delete embeddings for removed files
  for (const file of diff.deleted) {
    const chunkIds = await incrementalIndexer.markFileDeleted(file);
    await vectorStore.deleteMany(chunkIds);
  }

  // 4. Update state
  await incrementalIndexer.saveState();

  return stats;
}
```

**Benefits:**
- Fast re-indexing (seconds vs. minutes)
- Reduced API costs (only embed changed chunks)
- Scalable to large repositories

---

## 2. Retrieval System

### 2.1 Architecture

**Implementation:** src/services/retrieval/index.ts

The `RetrievalSystem` provides a **LangChain-integrated** interface for semantic code search.

**Why Vector Search Only?**
- Embeddings capture semantic meaning (not just keywords)
- Code is already indexed with rich metadata
- Vector search finds conceptually similar code
- No need for grep or keyword matching

**LangChain Integration:**
- Uses `VertexAIEmbeddings` for query embedding
- Returns `Document` objects compatible with LangGraph
- Standard retriever pattern for AI agents

### 2.2 Search Flow

```
User Query: "authentication middleware"
    ↓
Query Embedding (VertexAIEmbeddings)
    ↓
Vector Search API (Vertex AI Vector Search)
    ↓
Find Similar Embeddings (cosine similarity)
    ↓
Retrieve Top-K Chunks with Metadata
    ↓
Convert to LangChain Documents
    ↓
Return Documents[]
```

#### Detailed Process

**1. Query Embedding**

```typescript
// Using LangChain's VertexAIEmbeddings
const embeddings = new VertexAIEmbeddings({
  model: 'text-embedding-005'
});

const queryEmbedding = await embeddings.embedQuery(query);
// Returns: number[] (768-dimensional vector)
```

**2. Vector Search API Call**

```typescript
// Get public endpoint
const endpoint = endpoints.getFindNeighborsEndpoint();
// https://{domain}/v1/projects/{project}/locations/{location}/indexEndpoints/{indexEndpointId}:findNeighbors

// Search request
POST endpoint
Headers: {
  Authorization: `Bearer ${accessToken}`,
  Content-Type: 'application/json'
}
Body: {
  deployedIndexId: indexEndpointId,
  queries: [{
    datapoint: {
      featureVector: queryEmbedding  // 768-dim vector
    },
    neighborCount: limit * 2  // Fetch extra for filtering
  }],
  returnFullDatapoint: true   // Get embedding_metadata back
}
```

**3. Response Processing**

```typescript
Response: {
  nearestNeighbors: [{
    neighbors: [{
      datapoint: {
        datapointId: "src/auth/middleware.ts:a3b2c1d4",
        embeddingMetadata: {
          content: "export const authMiddleware = ...",
          file_path: "src/auth/middleware.ts",
          start_line: 10,
          end_line: 25,
          chunk_type: "function",
          function_name: "authMiddleware",
          keywords: "auth,middleware,token,verify",
          // ... more metadata
        }
      },
      distance: 0.234  // Lower = more similar (cosine distance)
    }]
  }]
}
```

**4. Convert to LangChain Documents**

```typescript
const documents: Document[] = [];

for (const neighbor of neighbors) {
  const metadata = neighbor.datapoint.embeddingMetadata;

  documents.push(new Document({
    pageContent: metadata.content,  // Original code
    metadata: {
      // Core identification
      id: neighbor.datapoint.datapointId,
      file_path: metadata.file_path,

      // Code location
      start_line: metadata.start_line,
      end_line: metadata.end_line,

      // Code structure
      chunk_type: metadata.chunk_type,
      function_name: metadata.function_name,
      class_name: metadata.class_name,

      // Search relevance
      distance: neighbor.distance,

      // Provenance (for debugging/citation)
      provenance: {
        id: neighbor.datapoint.datapointId,
        source: {
          type: 'repo_file',
          file: metadata.file_path,
          line_range: [metadata.start_line, metadata.end_line]
        },
        retriever: 'embedding',
        retrieved_at: new Date().toISOString(),
        content_hash: ''
      }
    }
  }));
}

return documents;
```

### 2.3 LangChain Integration

#### Document Format

LangChain's `Document` is the standard interface for retrieval:

```typescript
interface Document {
  pageContent: string;  // The actual content (code in our case)
  metadata: {
    // Any metadata we want to attach
    [key: string]: any;
  }
}
```

**Why Document Format?**
- **Standard interface** across LangChain ecosystem
- **Compatible with LangGraph** agents and tools
- **Rich metadata** preserved in structured format
- **Provenance tracking** for debugging and citation

#### Main Search Interface

```typescript
class RetrievalSystem {
  async search(query: string, options: SearchOptions = {}): Promise<Document[]> {
    // Always use semantic search - it's the most effective approach
    return this.semanticSearch(query, options);
  }

  async semanticSearch(query: string, options: SearchOptions = {}): Promise<Document[]> {
    const limit = options.limit || 10;

    // 1. Generate query embedding (LangChain)
    const queryEmbedding = await this.embeddings.embedQuery(query);

    // 2. Search vector store
    const response = await fetch(endpoint, {
      method: 'POST',
      body: JSON.stringify({
        deployedIndexId: this.config.indexEndpointId,
        queries: [{
          datapoint: { featureVector: queryEmbedding },
          neighborCount: limit * 2
        }],
        returnFullDatapoint: true
      })
    });

    // 3. Convert to Documents
    return this.convertToDocuments(response);
  }
}
```

#### Search Options

```typescript
interface SearchOptions {
  limit?: number;           // Max results (default: 10)
  fileTypes?: string[];     // Filter by extensions (not yet implemented)
  excludePaths?: string[];  // Exclude paths (not yet implemented)
  baseDir?: string;         // Base directory (not yet implemented)
}
```

**Note:** Currently, only `limit` is implemented. Filtering options are planned for future enhancement.

---

## 3. Configuration

### Environment Variables

Required configuration in `.env`:

```bash
# Google Cloud Project
GOOGLE_CLOUD_PROJECT=your-project-id

# Vertex AI Location
VERTEX_LOCATION=asia-southeast1

# Vector Search Index
VECTOR_SEARCH_INDEX_ID=your-index-id
VECTOR_SEARCH_INDEX_ENDPOINT=your-index-endpoint-id

# Optional: Public endpoint domain
VECTOR_SEARCH_PUBLIC_ENDPOINT=https://1696909215.asia-southeast1-your-project.vdb.vertexai.goog

# Optional: Embedding model
VERTEX_EMBEDDING_MODEL=text-embedding-005
```

### Vertex AI Configuration

**Implementation:** src/services/code-index/vertex-ai-config.ts

```typescript
interface VertexAIConfig {
  projectId: string;
  location: string;
  indexEndpointId: string;
  deployedIndexId: string;
  publicEndpointDomain?: string;
  embeddingModel: string;
}

// Load and validate configuration
const config = loadVertexAIConfig();

// Get API endpoints
const endpoints = new VertexAIEndpoints(config);
endpoints.getUpsertDatapointsEndpoint();    // For indexing
endpoints.getRemoveDatapointsEndpoint();    // For deletion
endpoints.getFindNeighborsEndpoint();       // For search
```

---

## 4. Usage Examples

### Indexing

```typescript
import { IndexOrchestrator } from './services/code-index/orchestrator.js';
import { VertexVectorStore } from './services/code-index/storage/vector-store.js';
import { VertexEmbeddingService } from './services/code-index/storage/embedding-service.js';

// Initialize services
const vectorStore = new VertexVectorStore();
const embeddingService = new VertexEmbeddingService();

// Create orchestrator
const orchestrator = new IndexOrchestrator(
  '/path/to/repository',
  vectorStore,
  embeddingService
);

// Incremental sync (only indexes changed files)
const stats = await orchestrator.syncRepository();
console.log(`Indexed ${stats.filesIndexed} files, ${stats.chunksCreated} chunks`);
console.log(`Duration: ${stats.duration}ms`);

// Force full re-index
await orchestrator.forceFullReindex();

// Get statistics
const indexStats = await orchestrator.getStats();
console.log(`Total files: ${indexStats.totalFiles}`);
console.log(`Total chunks: ${indexStats.totalChunks}`);
```

### Retrieval

```typescript
import { RetrievalSystem } from './services/retrieval/index.js';

// Initialize retrieval system
const retrieval = new RetrievalSystem();

// Search for code
const documents = await retrieval.search(
  'authentication middleware with JWT verification',
  { limit: 10 }
);

// Process results
for (const doc of documents) {
  console.log('File:', doc.metadata.file_path);
  console.log('Lines:', `${doc.metadata.start_line}-${doc.metadata.end_line}`);
  console.log('Type:', doc.metadata.chunk_type);
  console.log('Function:', doc.metadata.function_name);
  console.log('Distance:', doc.metadata.distance);
  console.log('Code:', doc.pageContent);
  console.log('---');
}
```

### Using with LangGraph

```typescript
import { RetrievalSystem } from './services/retrieval/index.js';
import { ChatVertexAI } from '@langchain/google-vertexai';

// Initialize services
const retrieval = new RetrievalSystem();
const llm = new ChatVertexAI({ model: 'gemini-2.0-flash-exp' });

// Retrieve relevant code
const documents = await retrieval.search(userQuery);

// Build context for LLM
const context = documents
  .map(doc => `File: ${doc.metadata.file_path}\n${doc.pageContent}`)
  .join('\n\n');

// Invoke LLM with retrieved context
const response = await llm.invoke([
  { role: 'system', content: 'You are a code assistant.' },
  { role: 'user', content: `Context:\n${context}\n\nQuestion: ${userQuery}` }
]);
```

---

## 5. Key Files Reference

### Indexing

| File | Purpose | Key Functions/Classes |
|------|---------|----------------------|
| `src/services/code-index/orchestrator.ts` | Main indexing coordinator | `IndexOrchestrator.syncRepository()` |
| `src/services/code-index/incremental-tracker.ts` | Change detection & state management | `IncrementalIndexer.detectChanges()` |
| `src/services/code-index/chunking/selector.ts` | Chunking strategy selector | `chunkFile()`, `isASTSupported()` |
| `src/services/code-index/chunking/strategies/ast-chunker.ts` | TypeScript/JavaScript AST chunker | `chunkCodeWithAST()` |
| `src/services/code-index/chunking/strategies/svelte-chunker.ts` | Svelte component chunker | `chunkSvelteWithAST()` |
| `src/services/code-index/chunking/strategies/astro-chunker.ts` | Astro component chunker | `chunkAstroWithAST()` |
| `src/services/code-index/chunking/strategies/tree-sitter-chunker.ts` | Tree-sitter multi-language chunker | `chunkCodeWithTreeSitter()` |
| `src/services/code-index/chunking/strategies/text-splitter-chunker.ts` | LangChain text splitter fallback | `chunkWithTextSplitter()` |
| `src/services/code-index/enrichment/metadata-enricher.ts` | Metadata extraction & enrichment | `ChunkMetadataEnricher.enrichChunk()` |
| `src/services/code-index/enrichment/tree-sitter-metadata.ts` | Tree-sitter metadata extraction | `TreeSitterMetadataExtractor.extractMetadata()` |
| `src/services/code-index/storage/embedding-service.ts` | Embedding generation | `embed(text)` |
| `src/services/code-index/storage/vector-store.ts` | Vector storage | `store()`, `deleteMany()` |
| `src/services/code-index/vertex-ai-config.ts` | Configuration management | `loadVertexAIConfig()`, `VertexAIEndpoints` |

### Retrieval

| File | Purpose | Key Functions/Classes |
|------|---------|----------------------|
| `src/services/retrieval/index.ts` | Main retrieval interface | `RetrievalSystem.search()`, `RetrievalSystem.semanticSearch()` |
| `src/services/retrieval/types.ts` | Type definitions | `SearchOptions`, `Document` |

---

## Summary

### Indexing Strategy

- **Multi-tier chunking**: Specialized parsers → Tree-sitter → Text splitter with automatic fallback
- **Universal AST parsing**: Tree-sitter supports TypeScript, JavaScript, Python (extensible)
- **Document-aware splitting**: RecursiveCharacterTextSplitter for markdown, docs, configs
- **AST-based metadata extraction**: Tree-sitter traversal for accurate semantic information
- **Metadata enrichment**: Extracts domain vocabulary and keywords from identifiers
- **Rich embedding text**: Combines code + context + metadata for better semantic search
- **Content-based IDs**: MD5 hashing enables reliable incremental updates
- **Incremental indexing**: Tracks file changes for fast re-indexing
- **Blacklist filtering**: Excludes binary files, lock files, and build artifacts
- **Vertex AI**: Provides scalable embedding generation and vector storage

### Retrieval Strategy

- **Semantic vector search** finds conceptually similar code (not just keywords)
- **LangChain integration** provides standard Document interface
- **Rich metadata** preserves code structure, location, and relationships
- **Single search method** keeps API simple and focused
- **Compatible with LangGraph** for AI agent workflows

### Key Architectural Decisions

1. **Tree-sitter over TypeScript Compiler API**: Universal parser supporting multiple languages, easier to extend
2. **Multi-tier chunking strategy**: Specialized → Tree-sitter → Text splitter provides optimal parsing for all file types
3. **RecursiveCharacterTextSplitter over line chunking**: Respects document structure, industry standard for RAG
4. **Blacklist filtering over whitelist**: Automatic support for new file types without configuration
5. **AST-based metadata extraction**: Tree-sitter traversal more accurate than regex patterns
6. **Metadata enrichment**: Extracts domain vocabulary for better search relevance
7. **Content-based IDs**: Reliable incremental indexing with content hashing
8. **LangChain integration**: Standard interfaces for AI/ML workflows
9. **Vector search only**: Sufficient for code retrieval, no need for hybrid search
