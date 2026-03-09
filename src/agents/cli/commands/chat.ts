/**
 * Chat command - Main interface for interacting with AURA
 */

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import readline from 'readline';
import { routeQuery, resumeQuery } from '@/agents/graphs/router';
import type { GraphResult } from '@/agents/types/contracts';

async function promptUser(message: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  return new Promise((resolve) => {
    rl.question(message, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

export class ChatCommand {
  createCommand(): Command {
    const cmd = new Command('chat')
      .description('Chat with AURA - ask questions or request code changes')
      .argument('<query>', 'Your question or request')
      .option('-t, --thread <id>', 'Thread ID for conversation context', `thread-${Date.now()}`)
      .action(async (query: string, options: { thread: string }) => {
        try {
          const spinner = ora('Processing your request...').start();

          let result = await routeQuery(query, options.thread) as GraphResult;

          spinner.stop();

          // Handle interrupts in a loop
          while (result.__interrupt__) {
            const interrupt = result.__interrupt__[0];
            console.log(chalk.yellow('\n⏸️  Approval required\n'));
            console.log(chalk.gray(interrupt.value.instruction));

            const userInput = await promptUser(chalk.cyan('\nYour response: '));

            spinner.start('Resuming...');
            result = await resumeQuery(options.thread, userInput) as GraphResult;
            spinner.stop();
          }

          console.log(chalk.blue('\n🤖 AURA\n'));
          console.log(result);
        } catch (error) {
          console.error(chalk.red('Error:'), error instanceof Error ? error.message : String(error));
          process.exit(1);
        }
      });

    return cmd;
  }
}
