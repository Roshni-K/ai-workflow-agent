/**
 * Example: LLM Agent Usage
 * Run with: npx tsx examples/llm-agent-usage.ts
 */

import 'dotenv/config';
import { createLLMAgent } from '../src/services/llm/index.js';
import { tool } from '@langchain/core/tools';
import { z } from 'zod';

async function testBasicAgent() {
  console.log('\n=== Test 1: Basic Agent ===');

  const agent = createLLMAgent({
    systemPrompt: 'You are a helpful assistant. Keep responses concise.',
    temperature: 0.7,
  });

  const result = await agent.invoke({
    messages: [{ role: 'user', content: 'What is 2+2? Answer with just the number.' }],
  });

  console.log('Question: What is 2+2?');
  console.log('Response:', result);
}

async function testAgentWithTool() {
  console.log('\n=== Test 2: Agent with Tool ===');

  // Create a simple calculator tool
  const calculatorTool = tool(
    async ({ operation, a, b }) => {
      switch (operation) {
        case 'add':
          return `${a + b}`;
        case 'multiply':
          return `${a * b}`;
        default:
          return 'Unknown operation';
      }
    },
    {
      name: 'calculator',
      description: 'Performs basic math operations (add, multiply)',
      schema: z.object({
        operation: z.enum(['add', 'multiply']).describe('The operation to perform'),
        a: z.number().describe('First number'),
        b: z.number().describe('Second number'),
      }),
    }
  );

  const agent = createLLMAgent({
    systemPrompt: 'You are a math assistant. Use the calculator tool for calculations.',
    tools: [calculatorTool],
    temperature: 0.3,
  });

  const result = await agent.invoke({
    messages: [{ role: 'user', content: 'What is 15 multiplied by 7?' }],
  });

  console.log('Question: What is 15 multiplied by 7?');
  console.log('Response:', result);
}

async function main() {
  try {
    await testBasicAgent();
    await testAgentWithTool();

    console.log('\n✅ All tests completed successfully!');
  } catch (error) {
    console.error('\n❌ Test failed:', error);
    process.exit(1);
  }
}

main();
