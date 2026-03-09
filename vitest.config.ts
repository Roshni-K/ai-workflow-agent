/// <reference types="vitest" />
import { defineConfig } from 'vitest/config';
import { coverageConfigDefaults } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: [
      'src/**/*.{test,spec}.{js,ts}',
      'tests/**/*.{test,spec}.{js,ts}',
    ],
    exclude: [
      'node_modules/**/*',
      'dist/**',
    ],
    reporters: ['default', 'junit'],
    outputFile: {
      junit: 'target/junit.xml'
    },
    coverage: {
      provider: 'v8',
      reportsDirectory: 'target/lcov-report',
      exclude: [
        ...coverageConfigDefaults.exclude,
        'tests/**',
        'node_modules/**',
        'dist/**',
        '**/*.d.ts',
        'target/**',
      ],
    },
  },
});