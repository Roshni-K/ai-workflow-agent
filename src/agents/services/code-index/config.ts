/**
 * Code indexing configuration
 */

/**
 * Unified ignore patterns for indexing
 * Organize by category for better maintainability
 */
export const IGNORE_PATTERNS = {
  // Directories to skip
  directories: [
    'node_modules',
    '.git',
    '.aura',
    'dist',
    'dist-server',
    'build',
    'target',
    '.next',
    'coverage',
    '.cache',
    'test-results',
    'buildParams',
    'public'
  ],

  // Specific files to skip (lock files, generated files)
  files: [
    'package-lock.json',
    'yarn.lock',
    'pnpm-lock.yaml',
    'bun.lockb',
  ],

  // File extensions to skip (binary files, media, archives)
  extensions: [
    '.png',
    '.jpg',
    '.jpeg',
    '.gif',
    '.svg',
    '.ico',
    '.woff',
    '.woff2',
    '.ttf',
    '.eot',
    '.mp4',
    '.mp3',
    '.pdf',
    '.zip',
    '.tar',
    '.gz',
    '.exe',
    '.dll',
    '.so',
    '.dylib',
  ],
};
