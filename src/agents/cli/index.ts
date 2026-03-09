#!/usr/bin/env node

// AURA CLI entry point

// Load environment variables FIRST before any other imports
import { config } from 'dotenv';
config();

// Now import everything else after env vars are loaded
import { Command } from 'commander';
import chalk from 'chalk';
import { ChatCommand } from './commands/index';

// Create the main CLI program
const program = new Command();

program
  .name('aura')
  .description('🤖 AURA - AI-powered code modification agent')
  .version('0.1.0');

// Add commands
const chatCommand = new ChatCommand();

program.addCommand(chatCommand.createCommand());

// Add global error handling
process.on('unhandledRejection', (reason, promise) => {
  console.error(chalk.red('Unhandled Rejection at:', promise, 'reason:', reason));
  process.exit(1);
});

process.on('uncaughtException', (error) => {
  console.error(chalk.red('Uncaught Exception:', error.message));
  if (process.argv.includes('--debug')) {
    console.error(error.stack);
  }
  process.exit(1);
});

// Parse command line arguments and execute
program.parse();

// If no command provided, show help
if (!process.argv.slice(2).length) {
  console.log(chalk.blue('🤖 AURA - AI-powered code modification agent\n'));
  program.help();
}