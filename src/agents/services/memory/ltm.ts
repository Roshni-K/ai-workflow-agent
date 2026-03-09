import { InMemoryStore } from '@langchain/langgraph';
import { createVertexAIEmbeddings } from '@/agents/utils/vertex-embeddings';
import { HumanMessage} from '@langchain/core/messages';
import type { LangGraphRunnableConfig } from '@langchain/langgraph';
import { estimateTokens } from '@/agents/utils/token-counter';
import { loadPrompt } from '@/agents/utils/prompt-loader';
import { formatPrompt } from '@/agents/utils/formatting';
import { createLLMAgent } from '@/agents/services/llm';
import { LTM_CONFIG as LTM_MODEL_CONFIG } from '@/agents/config';
import type { IntentSpec, LTMEntry } from '@/agents/types/contracts';
import { findCommonScope, extractPatternWithLLM } from '@/agents/utils/ltm-utils';
import * as stream from '@/agents/utils/status-writer';
import { StatusIcon } from '@/agents/utils/status-writer';
import { SummarizationSchema, type SummarizationOutput } from '@/agents/types/schemas';


// ============ Service Utilities ============

// Load summarization prompt
let summarizationPromptCache: string | null = null;
const getSummarizationPrompt = async (): Promise<string> => {
  if (!summarizationPromptCache) {
    summarizationPromptCache = await loadPrompt('ltm-summarize.system');
  }
  return summarizationPromptCache as string;
};

// ============ Configuration ============

const LTM_CONFIG = {
  EMBEDDING_MODEL: process.env.VERTEX_EMBEDDING_MODEL || 'text-embedding-005',
  SUMMARIZER_MODEL: LTM_MODEL_CONFIG.MODEL,
  CONTENT_THRESHOLD_TOKENS: 400,
  EMBEDDING_DIMS: 768,
  INDEX_FIELDS: ['content'] as string[],
} as const;

// ============ LTM Store Singleton (Development-Safe) ============

/**
 * Global store persistence to survive Next.js module cache clearing in development
 * Uses global object to maintain singleton across hot reloads
 */
declare global {
  var auraLtmStore: InMemoryStore | undefined;
  var auraLtmStoreId: number | undefined;
}

/**
 * Creates a new LTM store with VertexAI embeddings
 */
function createLTMStore(): InMemoryStore {
  console.log(`[LTM] Initializing new store with ${LTM_CONFIG.EMBEDDING_MODEL} embeddings...`);
  
  const store = new InMemoryStore({
    index: {
      embeddings: createVertexAIEmbeddings({ model: LTM_CONFIG.EMBEDDING_MODEL }),
      dims: LTM_CONFIG.EMBEDDING_DIMS,
      fields: LTM_CONFIG.INDEX_FIELDS,
    },
  });
  
  const storeId = Date.now();
  
  // Persist globally to survive module reloads
  global.auraLtmStore = store;
  global.auraLtmStoreId = storeId;
  
  console.log(`[LTM] Store created with ID: ${storeId}`);
  return store;
}

/**
 * Gets the singleton LTM store, creating it if needed
 */
function getLTMStore(): InMemoryStore {
  const existingStore = global.auraLtmStore;
  
  if (existingStore) {
    console.log(`[LTM] Reusing store ID: ${global.auraLtmStoreId}`);
    return existingStore;
  }
  
  console.log('[LTM] Creating new store instance');
  return createLTMStore();
}

/**
 * Gets the current store instance ID for debugging
 */
export const getStoreInstanceId = (): number | null => global.auraLtmStoreId ?? null;

// ============ Namespace Management ============

interface NamespaceContext {
  userId?: string;
  projectId?: string;
  intentType?: string;
}

export const buildNamespace = (context: NamespaceContext): string[] => {
  return [
    context.userId || 'default-user',
    context.projectId || 'mithril',
    context.intentType || 'CODE_CHANGE',
  ];
};

// ============ Content Processing ============

/**
 * Summarizes content for optimized storage and retrieval
 */
const summarizeContent = async (
  content: string,
  type: LTMEntry['type'],
  intentType?: string,
  scopeAreas?: string[],
  config?: LangGraphRunnableConfig
): Promise<string> => {
  const tokenCount = estimateTokens(content);

  if (tokenCount <= LTM_CONFIG.CONTENT_THRESHOLD_TOKENS) {
    return content;
  }

  try {
    const promptTemplate = await getSummarizationPrompt();
    const systemPrompt = formatPrompt(promptTemplate, {
      entryType: type,
      intentType: intentType || 'CODE_CHANGE',
      scopeAreas: scopeAreas?.join(', ') || 'general',
    });

    const tracedAgent = createLLMAgent({
      model: LTM_CONFIG.SUMMARIZER_MODEL,
      temperature: 0,
      systemPrompt,
      structuredOutput: SummarizationSchema,
      nodeName: 'ltm-summarization',
    });

    const result = await tracedAgent.invoke({
      messages: [new HumanMessage(content)],
    }, config) as SummarizationOutput; 

    const summarizedContent = result.summary.trim();
    
    if (!summarizedContent) {
      console.warn(`[LTM] No summary content for ${type}`);
      return content;
    }

    return summarizedContent || content;
  } catch (error) {
    console.warn(`[LTM] Content summarization failed for ${type}:`, error);
    return content; // Return original content if summarization fails
  }
};

export const recallSimilar = async (
  intent: IntentSpec,
  k: number,
  userId?: string,
  projectId?: string,
  config?: LangGraphRunnableConfig
): Promise<LTMEntry[]> => {
  console.log(`[LTM_INSTANCE] Retrieving - Instance ID: ${getStoreInstanceId()}`);
  
  const namespace = buildNamespace({ userId, projectId, intentType: intent.type });
  const results = await getLTMStore().search(namespace, {
    query: intent.query,
    limit: k,
  });

  const MEDIUM_SIMILARITY_THRESHOLD = 0.6;
  
  const filteredResults = results
    .filter(result => {
      const score = result.score || 0;
      return score >= MEDIUM_SIMILARITY_THRESHOLD;
    });

  console.log(`[LTM] Found ${filteredResults.length} similar entries for: "${intent.query}"`);
  
  // Show UI message for both found and not found cases
  if (filteredResults.length > 0) {
    stream.writeSuccess(
      config,
      `Found ${filteredResults.length} similar implementation${filteredResults.length > 1 ? 's' : ''} in memory`
    );
  } else {
    stream.writeInfo(config, 'No similar implementations found in memory', StatusIcon.THINK);
  }
  
  // Log retrieved entries as JSON (without embeddings for readability)
  const retrievedEntries = filteredResults.map((item) => item.value as LTMEntry);
  if (retrievedEntries.length > 0) {
    const entriesForLogging = retrievedEntries.map(entry => ({
      ...entry,
      embedding: `[${entry.embedding?.length || 0} dimensions]`,
    }));
    console.log('[LTM_RETRIEVED]', JSON.stringify(entriesForLogging, null, 2));
  }
  
  return retrievedEntries;
};

export const recallPatterns = async (
  scope: string[],
  intentType: string,
  userId?: string,
  projectId?: string,
  config?: LangGraphRunnableConfig
): Promise<LTMEntry[]> => {
  const namespace = buildNamespace({ userId, projectId, intentType });

  // Metadata filtering: Only return entries matching specific scope areas
  const results = await getLTMStore().search(namespace, {
    filter: {
      'metadata.scope': { $in: scope },
    },
    limit: 50,
  });

  const patterns = results
    .map((item) => item.value as LTMEntry)
    .sort((a, b) => (b.metadata.successCount ?? 0) - (a.metadata.successCount ?? 0));

  // Show UI message for both found and not found cases
  if (patterns.length > 0) {
    stream.writeSuccess(
      config,
      `Found ${patterns.length} implementation pattern${patterns.length > 1 ? 's' : ''} in memory`
    );
  } else {
    stream.writeInfo(config, 'No implementation patterns found in memory', StatusIcon.THINK);
  }

  return patterns;
};

export const storeSuccess = async (
  entry: LTMEntry,
  userId?: string,
  projectId?: string,
  config?: LangGraphRunnableConfig
): Promise<string> => {
  console.log(`[LTM_INSTANCE] Storing - Instance ID: ${getStoreInstanceId()}`);
  
  const namespace = buildNamespace({ userId, projectId, intentType: entry.metadata.intentType });

  // Check for similar existing entries using hybrid search:
  // Semantic search (query) + metadata filtering (intentType)
  const existing = await getLTMStore().search(namespace, {
    query: entry.content,
    filter: {
      'metadata.intentType': entry.metadata.intentType,
    },
    limit: 1,
  });

  const now = new Date().toISOString();

  if (existing.length > 0) {
    const existingEntry = existing[0].value as LTMEntry;
    const updatedEntry: LTMEntry = {
      ...existingEntry,
      metadata: {
        ...existingEntry.metadata,
        successCount: existingEntry.metadata.successCount + 1,
        lastUsed: now,
        tags: Array.from(
          new Set([...(existingEntry.metadata.tags ?? []), ...(entry.metadata.tags ?? [])])
        ),
      },
      updatedAt: now,
    };

    await getLTMStore().put(namespace, existingEntry.id, updatedEntry);
    console.log(`[LTM] Updated existing entry ${existingEntry.id} (success count: ${updatedEntry.metadata.successCount})`);
    
    // Notify UI about successful update
    stream.writeSuccess(config, `Updated memory entry (${updatedEntry.metadata.successCount} successes)`, StatusIcon.SAVE);
    
    // Log updated entry as JSON (without embeddings for readability)
    const entryForLogging = {
      ...updatedEntry,
      embedding: `[${updatedEntry.embedding?.length || 0} dimensions]`,
    };
    console.log('[LTM_UPDATED]', JSON.stringify(entryForLogging, null, 2));
    
    return existingEntry.id;
  }

  const optimizedEntry: LTMEntry = {
    ...entry,
    content: await summarizeContent(
      entry.content,
      entry.type,
      entry.metadata.intentType,
      entry.metadata.scope,
      config
    ),
    metadata: { ...entry.metadata, successCount: 1, lastUsed: now },
    createdAt: entry.createdAt || now,
    updatedAt: now,
  };

  // Generate embedding if empty
  if (optimizedEntry.embedding.length === 0) {
    const embeddings = createVertexAIEmbeddings({ model: LTM_CONFIG.EMBEDDING_MODEL });
    optimizedEntry.embedding = await embeddings.embedQuery(optimizedEntry.content);
  }

  await getLTMStore().put(namespace, entry.id, optimizedEntry);
  console.log(`[LTM] Stored new entry ${entry.id}`);
  
  // Notify UI about successful storage
  stream.writeSuccess(config, 'Successfully saved implementation to long-term memory');
  
  // Log stored entry as JSON (without embeddings for readability)
  const entryForLogging = {
    ...optimizedEntry,
    embedding: `[${optimizedEntry.embedding?.length || 0} dimensions]`,
  };
  console.log('[LTM_STORED]', JSON.stringify(entryForLogging, null, 2));
  
  // Check for pattern emergence after storing solution
  await checkAndExtractPatterns(namespace, optimizedEntry, config);
  
  return entry.id;
};

export const storeCorrection = async (
  entry: LTMEntry,
  userId?: string,
  projectId?: string,
  config?: LangGraphRunnableConfig
): Promise<string> => {
  const now = new Date().toISOString();
  const correctionEntry: LTMEntry = {
    ...entry,
    type: 'correction',
    content: await summarizeContent(
      entry.content,
      'correction',
      entry.metadata.intentType,
      entry.metadata.scope,
      config
    ),
    metadata: {
      ...entry.metadata,
      successCount: 1,
      lastUsed: now,
      tags: Array.from(new Set([...(entry.metadata.tags ?? []), 'correction'])),
    },
    createdAt: entry.createdAt || now,
    updatedAt: now,
  };

  const namespace = buildNamespace({
    userId,
    projectId,
    intentType: correctionEntry.metadata.intentType,
  });
  await getLTMStore().put(namespace, entry.id, correctionEntry);
  return entry.id;
};

export const searchByIntent = async (
  intent: IntentSpec,
  userId?: string,
  projectId?: string
): Promise<LTMEntry[]> => {
  // Metadata filtering: Match intent type and scope areas for precise results
  const filter = {
    'metadata.intentType': intent.type,
    ...(intent.scope.areas.length > 0 && {
      'metadata.scope': { $in: intent.scope.areas },
    }),
  };

  const namespace = buildNamespace({ userId, projectId, intentType: intent.type });
  // Hybrid search: Semantic similarity (query) + metadata filtering (filter)
  const results = await getLTMStore().search(namespace, {
    query: intent.query,
    filter,
    limit: 10,
  });

  const searchResults = results.map((item) => item.value as LTMEntry);
  
  return searchResults;
};

// ============ Pattern Extraction ============

/**
 * Store an extracted pattern
 */
const storePattern = async (namespace: string[], patternData: {
  content: string;
  scope: string[];
  successCount: number;
  derivedFrom: string[];
}): Promise<void> => {
  const now = new Date().toISOString();
  const patternId = `pattern-extracted-${Date.now()}`;
  
  const patternEntry: LTMEntry = {
    id: patternId,
    type: 'pattern',
    content: patternData.content,
    embedding: [],
    metadata: {
      intentType: 'CODE_CHANGE',
      scope: patternData.scope,
      successCount: patternData.successCount,
      lastUsed: now,
      approvedBy: 'auto-extracted',
      tags: []
    },
    provenance: [],
    createdAt: now,
    updatedAt: now
  };

  await getLTMStore().put(namespace, patternId, patternEntry);
  console.log(`[LTM] Pattern extracted and stored: ${patternId}`);
};

/**
 * Check for pattern emergence and extract patterns
 */
const checkAndExtractPatterns = async (
  namespace: string[], 
  newEntry: LTMEntry,
  config?: LangGraphRunnableConfig
): Promise<void> => {
  try {
    if (newEntry.type !== 'solution') {
      return;
    }

    // Find similar solutions in the same scope areas
    const similarSolutions = await getLTMStore().search(namespace, {
      filter: {
        'type': 'solution',
        'metadata.scope': { $in: newEntry.metadata.scope }
      },
      limit: 10
    });

    const solutions = similarSolutions.map(item => item.value as LTMEntry);
    
    // Need at least 2 solutions to extract a pattern
    if (solutions.length < 2) {
      return;
    }

    const commonScope = findCommonScope(solutions);
    
    if (commonScope.length === 0) {
      return;
    }

    // Check if we already have a pattern for this combination
    const existingPatterns = await getLTMStore().search(namespace, {
      filter: {
        'type': 'pattern',
        'metadata.scope': { $in: commonScope }
      },
      limit: 5
    });

    if (existingPatterns.length > 0) {
      return;
    }

    const extractedContent = await extractPatternWithLLM(solutions, config);
    await storePattern(namespace, {
      content: extractedContent,
      scope: commonScope,
      successCount: solutions.length,
      derivedFrom: solutions.map(s => s.id)
    });

  } catch (error) {
    console.warn('[LTM] Pattern extraction failed:', error);
  }
};
