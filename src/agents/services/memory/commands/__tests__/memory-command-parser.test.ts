import { describe, it, expect } from 'vitest';
import { parseMemoryCommand } from '../memory-command-parser';

describe('parseMemoryCommand', () => {
  it('parses "save as fact:" command', () => {
    const result = parseMemoryCommand('save as fact: Page renderer uses Astro islands');
    expect(result).toEqual({
      type: 'fact',
      scope: 'repo',
      repoId: undefined,
      statement: 'Page renderer uses Astro islands',
      raw: 'save as fact: Page renderer uses Astro islands',
    });
  });

  it('parses "save as fact for <repo>:" command', () => {
    const result = parseMemoryCommand('save as fact for mithril: Uses Tailwind for styling');
    expect(result).toEqual({
      type: 'fact',
      scope: 'repo',
      repoId: 'mithril',
      statement: 'Uses Tailwind for styling',
      raw: 'save as fact for mithril: Uses Tailwind for styling',
    });
  });

  it('parses "save as preference:" command with user scope', () => {
    const result = parseMemoryCommand('save as preference: Use 2-space indentation for TypeScript');
    expect(result).toEqual({
      type: 'preference',
      scope: 'user',
      repoId: undefined,
      statement: 'Use 2-space indentation for TypeScript',
      raw: 'save as preference: Use 2-space indentation for TypeScript',
    });
  });

  it('parses "save as guardrail:" command', () => {
    const result = parseMemoryCommand('save as guardrail: Always check null before accessing .data');
    expect(result).toEqual({
      type: 'guardrail',
      scope: 'repo',
      repoId: undefined,
      statement: 'Always check null before accessing .data',
      raw: 'save as guardrail: Always check null before accessing .data',
    });
  });

  it('parses "save as guardrail for org:" with org scope', () => {
    const result = parseMemoryCommand('save as guardrail for org: Always use semantic versioning');
    expect(result).toEqual({
      type: 'guardrail',
      scope: 'org',
      repoId: undefined,
      statement: 'Always use semantic versioning',
      raw: 'save as guardrail for org: Always use semantic versioning',
    });
  });

  it('parses "save as guardrail for <repo>:" with repo scope', () => {
    const result = parseMemoryCommand('save as guardrail for aura: Never use any in TypeScript');
    expect(result).toEqual({
      type: 'guardrail',
      scope: 'repo',
      repoId: 'aura',
      statement: 'Never use any in TypeScript',
      raw: 'save as guardrail for aura: Never use any in TypeScript',
    });
  });

  it('parses "save this as fact:" with optional "this"', () => {
    const result = parseMemoryCommand('save this as fact for mithril: always prefer functions over classes');
    expect(result?.type).toBe('fact');
    expect(result?.scope).toBe('repo');
    expect(result?.repoId).toBe('mithril');
    expect(result?.statement).toBe('always prefer functions over classes');
  });

  it('parses "remember as fact:" command', () => {
    const result = parseMemoryCommand('remember as fact: The API uses REST not GraphQL');
    expect(result?.type).toBe('fact');
    expect(result?.statement).toBe('The API uses REST not GraphQL');
  });

  it('parses "remember this as guardrail for org:" command', () => {
    const result = parseMemoryCommand('remember this as guardrail for org: Never commit secrets');
    expect(result?.type).toBe('guardrail');
    expect(result?.scope).toBe('org');
    expect(result?.statement).toBe('Never commit secrets');
  });

  it('parses "save this as a fact for <repo>:" with article "a"', () => {
    const result = parseMemoryCommand('save this as a fact for mithril: always prefer functions over classes');
    expect(result?.type).toBe('fact');
    expect(result?.repoId).toBe('mithril');
    expect(result?.statement).toBe('always prefer functions over classes');
  });

  it('parses "save a guardrail:" without "as"', () => {
    const result = parseMemoryCommand('save a guardrail: Never use eval');
    expect(result?.type).toBe('guardrail');
    expect(result?.statement).toBe('Never use eval');
  });

  it('parses "save as pattern:" command', () => {
    const result = parseMemoryCommand('save as pattern: Always wrap service calls in try-catch with chalk logging');
    expect(result).toEqual({
      type: 'pattern',
      scope: 'repo',
      repoId: undefined,
      statement: 'Always wrap service calls in try-catch with chalk logging',
      raw: 'save as pattern: Always wrap service calls in try-catch with chalk logging',
    });
  });

  it('parses "save as pattern for <repo>:" with repo scope', () => {
    const result = parseMemoryCommand('save as pattern for aura: Use formatPromptSections for all LLM prompts');
    expect(result).toEqual({
      type: 'pattern',
      scope: 'repo',
      repoId: 'aura',
      statement: 'Use formatPromptSections for all LLM prompts',
      raw: 'save as pattern for aura: Use formatPromptSections for all LLM prompts',
    });
  });

  it('parses "save as episodic:" command', () => {
    const result = parseMemoryCommand('save as episodic: Refactored auth to use middleware pattern');
    expect(result).toEqual({
      type: 'episodic',
      scope: 'repo',
      repoId: undefined,
      statement: 'Refactored auth to use middleware pattern',
      raw: 'save as episodic: Refactored auth to use middleware pattern',
    });
  });

  it('parses "remember this as an episodic:" with article "an"', () => {
    const result = parseMemoryCommand('remember this as an episodic: Fixed race condition in SSE stream');
    expect(result?.type).toBe('episodic');
    expect(result?.statement).toBe('Fixed race condition in SSE stream');
  });

  it('parses "save as episodic for org:" with org scope', () => {
    const result = parseMemoryCommand('save as episodic for org: Migrated all repos to ESM');
    expect(result?.type).toBe('episodic');
    expect(result?.scope).toBe('org');
    expect(result?.statement).toBe('Migrated all repos to ESM');
  });

  it('is case-insensitive', () => {
    const result = parseMemoryCommand('SAVE AS FACT: Something important');
    expect(result?.type).toBe('fact');
    expect(result?.statement).toBe('Something important');
  });

  it('handles extra whitespace', () => {
    const result = parseMemoryCommand('  save  as  fact :  spaced out statement  ');
    expect(result?.statement).toBe('spaced out statement');
  });

  it('returns null for non-memory messages', () => {
    expect(parseMemoryCommand('How do I fix this bug?')).toBeNull();
    expect(parseMemoryCommand('What does the auth module do?')).toBeNull();
    expect(parseMemoryCommand('save the file')).toBeNull();
    expect(parseMemoryCommand('')).toBeNull();
  });

  it('returns null for empty statement after colon', () => {
    expect(parseMemoryCommand('save as fact:   ')).toBeNull();
  });

  it('returns null for missing colon', () => {
    expect(parseMemoryCommand('save as fact something')).toBeNull();
  });
});
