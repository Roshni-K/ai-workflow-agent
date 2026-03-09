/**
 * LLM Agent with Code Discovery Tools Demo
 *
 * Demonstrates how to create an LLM agent with grep/glob tools.
 * The agent can search code and answer questions about the codebase.
 */
import 'dotenv/config';
import { createLLMAgent } from '../src/services/llm/index.js';
import { filesystemTools } from '../src/tools/filesystem/index.js';
import { HumanMessage } from '@langchain/core/messages';

async function runAgentDemo() {
  console.log('=== Creating LLM Agent with Code Discovery Tools ===\n');

  // Check environment
  if (!process.env.GOOGLE_CLOUD_PROJECT) {
    console.error('Error: GOOGLE_CLOUD_PROJECT environment variable not set');
    console.error('Please set it in your .env file or export it');
    return;
  }

  console.log('Using project:', process.env.GOOGLE_CLOUD_PROJECT);
  console.log();

  // Create agent with code discovery tools
  const agent = createLLMAgent({
    systemPrompt: `You are a helpful coding assistant with code search capabilities.
You can use grep to search file contents and glob to find files.
When answering questions, use these tools to explore the codebase.
Always be concise and helpful in your responses.`,
    tools: filesystemTools,
    temperature: 0.3,
  });

  // Example: Ask agent to search the codebase
  const query = 'Find all files that import from "@langchain/core/tools"';
  console.log(`Query: "${query}"\n`);

  try {
    const result = await agent.invoke({
      messages: [new HumanMessage(query)],
    });

    // Get the final AI message
    const finalMessage = result.messages[result.messages.length - 1];
    console.log('Agent Response:');
    console.log(finalMessage.content);
  } catch (error: unknown) {
    if (error instanceof Error) {
      console.error('Error invoking agent:', error.message);
      console.error('Stack:', error.stack);
    } else {
      console.error('Error invoking agent:', String(error));
    }
    throw error;
  }

  console.log('\n=== Demo Complete ===');
}

// Run demo
runAgentDemo().catch((error) => {
  console.error('\nError running demo:', error.message);
  console.error('\nNote: This demo requires:');
  console.error('  1. GOOGLE_CLOUD_PROJECT environment variable');
  console.error('  2. Valid GCP credentials (gcloud auth application-default login)');
  process.exit(1);
});
