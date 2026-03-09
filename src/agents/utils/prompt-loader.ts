/**
 * Prompt Loading Utility
 *
 * Centralized utility for loading prompt templates from markdown files.
 * Supports versioning via PROMPT_VERSION env var.
 */

import { readFile, readdir } from 'fs/promises';
import { join, dirname, basename } from 'path';
import { formatPrompt } from './formatting';

const PROMPTS_DIR = join(process.cwd(), 'src/agents/prompts');

/**
 * Cache for directory listings used by "latest" version resolution.
 * Populated once per directory, persists for the process lifetime.
 */
const dirListingCache = new Map<string, string[]>();

async function getDirectoryListing(dir: string): Promise<string[]> {
  const cached = dirListingCache.get(dir);
  if (cached) return cached;

  try {
    const entries = await readdir(dir);
    dirListingCache.set(dir, entries);
    return entries;
  } catch {
    return [];
  }
}

/**
 * Resolve the versioned prompt file path.
 *
 * PROMPT_VERSION env var controls versioning:
 * - unset/empty: load base file (e.g., research.system.md)
 * - "v2": try research.system.v2.md, fall back to base
 * - "latest": scan for highest .v{N}.md, fall back to base
 *
 * @returns Ordered list of candidate paths to try (first match wins)
 */
async function resolveVersionedPaths(baseName: string): Promise<string[]> {
  const version = process.env.PROMPT_VERSION?.trim();
  const basePath = join(PROMPTS_DIR, `${baseName}.md`);

  if (!version) {
    return [basePath];
  }

  if (version === 'latest') {
    // Scan directory for versioned files matching this base name
    const dir = dirname(join(PROMPTS_DIR, baseName));
    const fileBaseName = basename(baseName);
    const entries = await getDirectoryListing(dir);

    // Find all files matching {baseName}.v{N}.md
    const versionRegex = new RegExp(`^${escapeRegex(fileBaseName)}\\.v(\\d+)\\.md$`);
    const versions: number[] = [];
    for (const entry of entries) {
      const match = entry.match(versionRegex);
      if (match) {
        versions.push(parseInt(match[1], 10));
      }
    }

    if (versions.length > 0) {
      // Sort descending, try highest version first
      versions.sort((a, b) => b - a);
      const candidates = versions.map(v => join(dir, `${fileBaseName}.v${v}.md`));
      candidates.push(basePath); // fallback to base
      return candidates;
    }

    return [basePath];
  }

  // Specific version like "v2"
  const versionedPath = join(PROMPTS_DIR, `${baseName}.${version}.md`);
  return [versionedPath, basePath];
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Load a prompt from the prompts directory with optional versioning.
 *
 * @param filename - Name of the prompt file (without .md extension)
 * @param variables - Optional variables to interpolate into the template
 * @param options - Optional settings (e.g., { optional: true } to return '' on missing)
 * @returns Promise resolving to the prompt content
 */
export async function loadPrompt(
  filename: string,
  variables?: Record<string, string | boolean | undefined>,
  options?: { optional?: boolean }
): Promise<string> {
  try {
    // Handle both with and without .md extension
    const baseName = filename.endsWith('.md') ? filename.slice(0, -3) : filename;
    const candidates = await resolveVersionedPaths(baseName);

    let template: string | null = null;
    let loadedPath: string | null = null;

    for (const candidatePath of candidates) {
      try {
        template = await readFile(candidatePath, 'utf-8');
        loadedPath = candidatePath;
        break;
      } catch {
        // Try next candidate
        continue;
      }
    }

    if (template === null) {
      throw new Error(`No prompt file found for '${filename}'`);
    }

    // Log version resolution if a versioned file was loaded
    const version = process.env.PROMPT_VERSION?.trim();
    if (version && loadedPath && !loadedPath.endsWith(`${baseName}.md`)) {
      const resolvedFile = basename(loadedPath);
      console.log(`[Prompt Loader] ${baseName} → ${resolvedFile}`);
    }

    // If variables provided, format the template
    if (variables) {
      return formatPrompt(template, variables);
    }

    return template;
  } catch (error) {
    // If optional flag is set, return empty string instead of throwing
    if (options?.optional) {
      console.log(`[Prompt Loader] Optional prompt '${filename}' not found - skipping`);
      return '';
    }

    console.error(`Failed to load prompt file: ${filename}`, error);
    throw new Error(
      `Critical error: Could not load required prompt file '${filename}.md'. Check if the file exists in src/agents/prompts/`
    );
  }
}
