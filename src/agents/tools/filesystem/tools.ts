/**
 * Filesystem Tools Array
 */

import { grepTool } from './grep';
import { globTool } from './glob';
import { readFileTool } from './read';
import { writeFileTool } from './write';

/**
 * Filesystem tools for code discovery and file operations
 * - grep: Search file contents with regex
 * - glob: Find files matching patterns
 * - read_file: Read file contents (full or line ranges)
 * - write_file: Write/append/create files
 */
const filesystemTools = [grepTool, globTool, readFileTool, writeFileTool];

export default filesystemTools;
