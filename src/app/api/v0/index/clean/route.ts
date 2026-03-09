/**
 * DELETE /api/v0/index/clean
 *
 * Clean vector DB - deletes all embeddings from the entire vector database
 * This uses the query-based approach to find all datapoints and delete them
 *
 * Example:
 * curl -X DELETE http://localhost:3000/api/v0/index/clean
 */

import { NextRequest, NextResponse } from 'next/server';
import { GoogleAuth } from 'google-auth-library';
import { createVertexAIEmbeddings } from '@/agents/utils/vertex-embeddings';
import type { VertexAIEmbeddings } from '@langchain/google-vertexai';
import { getVertexAIConfig, getVertexAIEndpoints, VERTEX_AI_SCOPES } from '@/agents/services/code-index/config/vertex-ai-config';
import { logger } from '@/agents/utils/logger';

/**
 * Query vector DB to get all datapoint IDs
 */
async function getAllDatapointIds(
  embeddings: VertexAIEmbeddings,
  auth: GoogleAuth,
  vertexConfig: ReturnType<typeof getVertexAIConfig>,
  endpoints: ReturnType<typeof getVertexAIEndpoints>,
  repoName?: string
): Promise<string[]> {
  // Generate a dummy embedding to query with
  const dummyEmbedding = await embeddings.embedQuery('dummy query');
  const accessToken = await auth.getAccessToken();

  // Build query with repository filter inside datapoint
  const datapoint: {
    featureVector: number[];
    restricts?: Array<{ namespace: string; allowList: string[] }>;
  } = {
    featureVector: dummyEmbedding,
  };

  if (repoName) {
    datapoint.restricts = [
      {
        namespace: 'repository',
        allowList: [repoName],
      },
    ];
  }

  const query = {
    datapoint,
    neighborCount: 10000, // Max results to get all datapoints
  };

  const response = await fetch(endpoints.findNeighbors, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      deployedIndexId: vertexConfig.deployedIndexId,
      queries: [query],
      returnFullDatapoint: false, // We only need IDs
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to query index: ${response.statusText} - ${errorText}`);
  }

  const result = await response.json();
  const neighbors = result.nearestNeighbors?.[0]?.neighbors || [];

  const ids = neighbors
    .map((n: unknown) => {
      const datapoint = (n as { datapoint?: { datapointId?: string; datapoint_id?: string } }).datapoint;
      return datapoint?.datapointId || datapoint?.datapoint_id;
    })
    .filter(Boolean) as string[];

  return ids;
}

/**
 * Delete datapoints from vector DB in batches
 */
async function deleteDatapoints(
  ids: string[],
  auth: GoogleAuth,
  endpoints: ReturnType<typeof getVertexAIEndpoints>
): Promise<{ deleted: number; unsupported: boolean }> {
  if (ids.length === 0) {
    return { deleted: 0, unsupported: false };
  }

  const accessToken = await auth.getAccessToken();
  const batchSize = 100;
  let totalDeleted = 0;

  for (let i = 0; i < ids.length; i += batchSize) {
    const batch = ids.slice(i, i + batchSize);

    const response = await fetch(endpoints.removeDatapoints, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        datapoint_ids: batch,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();

      // Check if delete API is not supported
      if (response.status === 404 || errorText.includes('MethodNotFound') || errorText.includes('UNIMPLEMENTED')) {
        logger.warn('Vector DB delete API not supported');
        return { deleted: 0, unsupported: true };
      }

      throw new Error(`Failed to delete batch: ${response.statusText} - ${errorText}`);
    }

    totalDeleted += batch.length;

    // Rate limiting between batches
    if (i + batchSize < ids.length) {
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }

  return { deleted: totalDeleted, unsupported: false };
}

export async function DELETE(request: NextRequest) {
  try {
    // Get repoPath from request body (for multi-repo)
    const body = await request.json().catch(() => ({}));
    const { repoPath } = body;
    const repoName = repoPath ? repoPath.split('/').pop() : undefined;

    // Get Vertex AI configuration
    const vertexConfig = getVertexAIConfig();
    const endpoints = getVertexAIEndpoints();

    // Validate configuration
    if (!vertexConfig.projectId || !vertexConfig.deployedIndexId || !vertexConfig.indexEndpointId) {
      return NextResponse.json(
        {
          error: 'Missing required environment variables: GOOGLE_CLOUD_PROJECT, VECTOR_SEARCH_INDEX_ID, VECTOR_SEARCH_INDEX_ENDPOINT',
        },
        { status: 500 }
      );
    }

    // Initialize authentication and embeddings
    const auth = new GoogleAuth({
      scopes: VERTEX_AI_SCOPES,
    });

    const embeddings = createVertexAIEmbeddings({
      model: vertexConfig.embeddingModel,
    });

    logger.info('Starting vector DB cleanup', {
      projectId: vertexConfig.projectId,
      indexId: vertexConfig.deployedIndexId,
      repository: repoName,
    });

    // Query for all datapoints (filtered by repo if specified)
    const ids = await getAllDatapointIds(embeddings, auth, vertexConfig, endpoints, repoName);

    if (ids.length === 0) {
      return NextResponse.json({
        message: 'Vector DB is already empty',
        deletedDatapoints: 0,
      });
    }

    logger.info(`Found ${ids.length} datapoints to delete`);

    // Delete datapoints
    const result = await deleteDatapoints(ids, auth, endpoints);

    if (result.unsupported) {
      return NextResponse.json({
        message: 'Vector DB delete API not supported - manual rebuild required',
        warning: 'You need to manually rebuild the index in GCP Console',
        instructions: [
          'Go to Vertex AI > Vector Search in GCP Console',
          `Find index ID: ${vertexConfig.deployedIndexId}`,
          'Click "Update" and provide an empty dataset',
          'Or delete and recreate the index',
        ],
        foundDatapoints: ids.length,
        deletedDatapoints: 0,
      }, { status: 501 }); // 501 Not Implemented
    }

    logger.info(`Successfully deleted ${result.deleted} datapoints`);

    return NextResponse.json({
      message: 'Vector DB cleaned successfully',
      deletedDatapoints: result.deleted,
    });
  } catch (error) {
    logger.error('Error cleaning vector DB', { error });
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
