/**
 * Code Discovery Tools Demo
 *
 * Demonstrates how to use grep and glob tools for code search.
 *
 * Run with: npx tsx examples/tools-demo.ts
 */
import { filesystemTools, grepTool, globTool } from '../src/tools/filesystem/index.js';

async function demoTools() {
  console.log('=== Code Discovery Tools Demo ===\n');

  // Demo 1: Find TypeScript files
  console.log('1. Finding TypeScript files in src/tools...');
  const globResult = await globTool.invoke({
    pattern: '**/*.ts',
    path: './src/tools',
    maxResults: 10,
  });
  console.log(globResult);
  console.log();

  // Demo 2: Search for imports
  console.log('2. Searching for "@langchain/core" imports...');
  const grepResult = await grepTool.invoke({
    pattern: "from '@langchain/core",
    path: './src/tools',
    contextLines: 1,
  });
  console.log(grepResult.substring(0, 500));
  console.log();

  // Demo 3: Show all tools
  console.log('3. Available code discovery tools:');
  filesystemTools.forEach((tool) => {
    console.log(`   - ${tool.name}: ${tool.description}`);
  });
  console.log();

  console.log('=== Demo Complete ===');
}

// Run demo
demoTools().catch(console.error);
