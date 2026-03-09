/**
 * Formatting utilities
 *
 * Pure functions for formatting prompts, templates, etc.
 */

import chalk from 'chalk';

/**
 * Format prompt template with variables
 *
 * Replaces {{variable}} placeholders with actual values
 * Supports simple conditionals: {{#if variable}}...{{/if}}
 */
export function formatPrompt(
  template: string,
  variables: Record<string, string | boolean | undefined>
): string {
  let result = template;

  // Handle conditionals: {{#if variable}}content{{/if}}
  // Replace with content if variable is truthy, remove if falsy
  result = result.replace(
    /\{\{#if (\w+)\}\}([\s\S]*?)\{\{\/if\}\}/g,
    (_match: string, key: string, content: string) => {
      const value = variables[key];
      return value ? content : '';
    }
  );

  // Handle simple variable replacements
  result = Object.entries(variables).reduce(
    (acc, [key, value]) =>
      acc.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), value?.toString() || ''),
    result
  );

  return result;
}

/**
 * Truncate text to max length with ellipsis
 */
export function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }
  return text.slice(0, maxLength - 3) + '...';
}

/**
 * Format file size in human-readable format
 */
export function formatFileSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = bytes;
  let unitIndex = 0;

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }

  return `${size.toFixed(2)} ${units[unitIndex]}`;
}

/**
 * Format duration in human-readable format
 */
export function formatDuration(ms: number): string {
  if (ms < 1000) {
    return `${ms}ms`;
  }
  if (ms < 60000) {
    return `${(ms / 1000).toFixed(1)}s`;
  }
  if (ms < 3600000) {
    return `${(ms / 60000).toFixed(1)}m`;
  }
  return `${(ms / 3600000).toFixed(1)}h`;
}

/**
 * Pluralize word based on count
 */
export function pluralize(word: string, count: number, suffix = 's'): string {
  return count === 1 ? word : `${word}${suffix}`;
}

/**
 * Format prompt sections according to HLD specification
 *
 * Takes a record of section names to content and formats them as:
 * # SECTION_NAME
 *
 * content
 *
 * Sections with undefined, null, or empty values are filtered out.
 *
 * @param sections - Record of section names to content
 * @returns Formatted prompt string with section headers
 *
 * @example
 * ```typescript
 * const prompt = formatPromptSections({
 *   SYSTEM: 'You are a helpful assistant',
 *   TASK: 'Analyze the code',
 *   CONTEXT: codeSnippets.join('\n---\n')
 * });
 * // Returns:
 * // # SYSTEM
 * //
 * // You are a helpful assistant
 * //
 * // # TASK
 * //
 * // Analyze the code
 * //
 * // # CONTEXT
 * //
 * // ... code snippets ...
 * ```
 */
export function formatPromptSections(sections: Record<string, string>): string {
  return Object.entries(sections)
    .filter(([_, value]) => value !== undefined && value !== null && value.trim().length > 0)
    .map(([key, value]) => `# ${key}\n\n${value}`)
    .join('\n\n');
}

/**
 * Builds feedback section from error history for code generation prompts
 */
export function buildFeedbackSection(errorHistory: Array<{ type?: string; step?: number; timestamp?: string | Date; feedback?: string; error?: string; errors?: Array<{ message: string; code: string; severity: string }> }>): string {
  if (!errorHistory || errorHistory.length === 0) {
    return '';
  }

  const feedbackEntries = errorHistory
    .map((entry, idx: number) => {
      const iterationNum = idx + 1;
      const feedbackType = entry.type === 'approval_feedback'
        ? 'Human Approval Feedback'
        : 'Validation Error';
      const stepInfo = entry.step !== undefined ? `**Step**: ${entry.step + 1}\n` : '';
      const timestamp = entry.timestamp instanceof Date ? entry.timestamp.toISOString() : (entry.timestamp || 'N/A');
      const feedbackContent = entry.feedback || entry.error || (entry.errors ? entry.errors.map(e => `${e.severity}: ${e.message}`).join('\n') : JSON.stringify(entry));

      return `## Iteration ${iterationNum} - ${feedbackType}
${stepInfo}**Timestamp**: ${timestamp}
**Feedback/Error**:
${feedbackContent}`;
    })
    .join('\n---\n');

  return `# Previous Feedback & Errors

You have received feedback ${errorHistory.length} time(s). Address ALL feedback below:

${feedbackEntries}

**IMPORTANT**: Address ALL feedback points above.`;
}

/**
 * Builds files section with current content for code generation prompts
 */
export function buildFilesSection(
  fileContents: Record<string, string>,
  filesToModify: string[],
  filesToAdd: string[]
): string {
  const allFiles = [...filesToModify, ...filesToAdd];
  const newFilesSet = new Set(filesToAdd);

  return allFiles
    .map((filePath: string) => {
      const status = newFilesSet.has(filePath) ? ' (NEW FILE - to be created)' : '';
      const content = fileContents[filePath] || '';
      return `${filePath}${status}:
\`\`\`
${content}
\`\`\``;
    })
    .join('\n');
}

/**
 * Display patch files with action indicators
 */
export function displayPatchFiles(files: Array<{ path: string; action: string }>): void {
  console.log(chalk.blue(`📦 Generated patch for ${files.length} file(s):`));
  files.forEach((file, idx) => {
    const actionEmoji = file.action === 'create' ? '✨' : file.action === 'delete' ? '🗑️' : '✏️';
    console.log(chalk.cyan(`  ${idx + 1}. ${actionEmoji} ${file.path}`));
  });
}

/**
 * Create patch from code generation output
 */
export function createPatchFromOutput(
  generatedFiles: Array<{ path: string; content: string }>,
  createFiles: Set<string>,
  filesToDelete: string[],
  summary?: string
): { files: Array<{ path: string; action: 'create' | 'update' | 'delete'; content: string }>; diff: string; explanation: string } {
  const files: Array<{ path: string; action: 'create' | 'update' | 'delete'; content: string }> = generatedFiles.map(f => ({
    path: f.path,
    action: createFiles.has(f.path) ? ('create' as const) : ('update' as const),
    content: f.content
  }));

  // Add delete actions
  if (filesToDelete.length > 0) {
    const deleteEntries = filesToDelete.map(path => ({
      path,
      action: 'delete' as const,
      content: ''
    }));
    files.push(...deleteEntries);
  }

  return {
    files,
    diff: '',
    explanation: summary || 'Code changes applied',
  };
}
