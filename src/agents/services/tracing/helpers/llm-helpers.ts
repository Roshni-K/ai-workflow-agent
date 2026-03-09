/**
 * LLM Helper Functions
 * 
 * Utility functions for LLM tracing wrapper.
 */

import { NODE_TRACING_CONFIG } from '../config/nodes';
import { mapVertexUsageToLangfuseDetails } from '../utils/usage-converter';

/**
 * Infer model type from node name for filtering
 */
export function inferModelType(nodeName?: string): string {
  if (!nodeName) return 'unknown';
  
  const nodeConfig = nodeName ? NODE_TRACING_CONFIG[nodeName] : undefined;
  return nodeConfig?.baseMetadata?.model as string || 'unknown';
}

/**
 * Extract usage details and actual result from LLM response
 * 
 * Handles both { data, usage } format and plain results
 */
export function extractUsageAndData(result: unknown): {
  usageDetails?: Record<string, number>;
  actualResult: unknown;
} {
  if (!result || typeof result !== 'object') {
    return { actualResult: result };
  }
  
  const resultObj = result as Record<string, unknown>;
  
  const usageDetails = 'usage' in resultObj
    ? mapVertexUsageToLangfuseDetails(resultObj.usage)
    : undefined;
  
  const actualResult = 'data' in resultObj
    ? resultObj.data ?? result
    : result;
  
  return { usageDetails, actualResult };
}
