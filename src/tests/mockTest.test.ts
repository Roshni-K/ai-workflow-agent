// Simple mock test file
import { describe, it, expect } from 'vitest';

describe('Mock Test', () => {
  it('should pass basic math test', () => {
    expect(1 + 1).toBe(2);
  });

  it('should pass string test', () => {
    expect('hello').toBe('hello');
  });
});
