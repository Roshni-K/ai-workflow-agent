/**
 * Usage Data Converter
 *
 * Utility to convert Vertex AI usage metadata to Langfuse usageDetails format.
 */

export function mapVertexUsageToLangfuseDetails(
  usage: unknown
): Record<string, number> | undefined {
  // Validate input
  if (!usage || typeof usage !== 'object') {
    return undefined;
  }
  
  const usageObj = usage as Record<string, unknown>;
  const details: Record<string, number> = {};
  
  // Core token counts (standard Langfuse format)
  if (typeof usageObj.input_tokens === 'number') {
    details.input = usageObj.input_tokens;
  }
  if (typeof usageObj.output_tokens === 'number') {
    details.output = usageObj.output_tokens;
  }
  if (typeof usageObj.total_tokens === 'number') {
    details.total = usageObj.total_tokens;
  }
  
  // Alternative field names (for compatibility)
  if (typeof usageObj.promptTokenCount === 'number' && !details.input) {
    details.input = usageObj.promptTokenCount;
  }
  if (typeof usageObj.candidatesTokenCount === 'number' && !details.output) {
    details.output = usageObj.candidatesTokenCount;
  }
  if (typeof usageObj.totalTokenCount === 'number' && !details.total) {
    details.total = usageObj.totalTokenCount;
  }
  
  // Detailed token breakdowns (input)
  if (usageObj.input_token_details && typeof usageObj.input_token_details === 'object') {
    const inputDetails = usageObj.input_token_details as Record<string, number>;
    for (const [key, value] of Object.entries(inputDetails)) {
      if (typeof value === 'number') {
        details[`input_${key}`] = value;
      }
    }
  }
  
  // Detailed token breakdowns (output)
  if (usageObj.output_token_details && typeof usageObj.output_token_details === 'object') {
    const outputDetails = usageObj.output_token_details as Record<string, number>;
    for (const [key, value] of Object.entries(outputDetails)) {
      if (typeof value === 'number') {
        details[`output_${key}`] = value;
      }
    }
  }
  
  // Return undefined if no valid usage data found
  return Object.keys(details).length > 0 ? details : undefined;
}
