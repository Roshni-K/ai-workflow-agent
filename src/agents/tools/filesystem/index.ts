/**
 * Filesystem Tools
 */

export { grepTool } from './grep';
export { globTool } from './glob';
export { readFileTool } from './read';
export { writeFileTool } from './write';

/**
 * All code discovery tools as an array
 * Convenient for passing to createLLMAgent()
 *
 * @example
 * ```typescript
 * import { filesystemTools } from './tools/filesystem';
 * import { createLLMAgent } from './services/llm';
 *
 * const agent = createLLMAgent({
 *   systemPrompt: "You are a helpful coding assistant",
 *   tools: filesystemTools
 * });
 * ```
 */
export { default as filesystemTools } from './tools';
