/**
 * GitHub App Authentication Service
 *
 * Provides installation tokens for server-side GitHub operations (git clone, API calls).
 * Auto-discovers all orgs where the app is installed — no per-org configuration needed.
 *
 * Replaces the legacy GITHUB_TOKEN PAT approach.
 *
 * Required env vars:
 *   GITHUB_APP_ID          - GitHub App ID (numeric)
 *   GITHUB_APP_PRIVATE_KEY - PEM private key (raw or base64-encoded)
 *
 * Optional env vars:
 *   GITHUB_APP_CLIENT_ID     - For OAuth (used by NextAuth, not here)
 *   GITHUB_APP_CLIENT_SECRET - For OAuth (used by NextAuth, not here)
 */

import { createAppAuth } from '@octokit/auth-app';
import { Octokit } from '@octokit/rest';
import { logger } from '@/agents/utils/logger';

interface InstallationCache {
  /** Map of org/user login → installation ID */
  installations: Map<string, number>;
  /** Timestamp of last refresh */
  lastRefreshed: number;
}

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

let installationCache: InstallationCache | null = null;

/**
 * Decode the private key from env var.
 * Supports both raw PEM and base64-encoded PEM.
 */
function getPrivateKey(): string {
  const raw = process.env.GITHUB_APP_PRIVATE_KEY;
  if (!raw) {
    throw new Error(
      'GITHUB_APP_PRIVATE_KEY environment variable is required. ' +
        'Generate a private key in your GitHub App settings and set it as an env var.'
    );
  }

  // If it starts with "-----BEGIN", it's already a raw PEM
  if (raw.startsWith('-----BEGIN')) {
    return raw;
  }

  // Otherwise, assume base64-encoded
  const decoded = Buffer.from(raw, 'base64').toString('utf-8');
  if (!decoded.startsWith('-----BEGIN')) {
    throw new Error(
      'GITHUB_APP_PRIVATE_KEY is not a valid PEM key. ' +
        'Provide either a raw PEM string or a base64-encoded PEM.'
    );
  }
  return decoded;
}

/**
 * Get the GitHub App ID from env var.
 */
function getAppId(): number {
  const appId = process.env.GITHUB_APP_ID;
  if (!appId) {
    throw new Error(
      'GITHUB_APP_ID environment variable is required. ' +
        'Find the App ID on your GitHub App settings page.'
    );
  }
  const parsed = Number(appId);
  if (isNaN(parsed)) {
    throw new Error(`GITHUB_APP_ID must be a number, got: "${appId}"`);
  }
  return parsed;
}

/**
 * Create an Octokit instance authenticated as the GitHub App (JWT auth).
 * This is used for app-level API calls like listing installations.
 */
function createAppOctokit(): Octokit {
  return new Octokit({
    authStrategy: createAppAuth,
    auth: {
      appId: getAppId(),
      privateKey: getPrivateKey(),
    },
  });
}

/**
 * Discover all installations of the GitHub App.
 * Returns a map of org/user login → installation ID.
 */
async function discoverInstallations(): Promise<Map<string, number>> {
  const octokit = createAppOctokit();
  const installations = new Map<string, number>();

  // Paginate through all installations
  const response = await octokit.paginate(octokit.rest.apps.listInstallations, {
    per_page: 100,
  });

  for (const installation of response) {
    const login = installation.account?.login;
    if (login) {
      installations.set(login.toLowerCase(), installation.id);
      logger.debug('Discovered GitHub App installation', {
        org: login,
        installationId: installation.id,
      });
    }
  }

  logger.info('GitHub App installation discovery complete', {
    count: installations.size,
    orgs: Array.from(installations.keys()),
  });

  return installations;
}

/**
 * Get the cached installation map, refreshing if stale or missing.
 */
async function getInstallationMap(): Promise<Map<string, number>> {
  const now = Date.now();

  if (installationCache && now - installationCache.lastRefreshed < CACHE_TTL_MS) {
    return installationCache.installations;
  }

  const installations = await discoverInstallations();
  installationCache = {
    installations,
    lastRefreshed: now,
  };

  return installations;
}

/**
 * Get a short-lived installation access token for a specific org.
 *
 * The installation ID is auto-discovered from the GitHub API.
 * Tokens are cached and auto-renewed by @octokit/auth-app.
 *
 * @param org - GitHub org or user login. If omitted, uses the first available installation.
 * @returns Installation access token string
 * @throws Error if the app is not installed on the requested org
 */
export async function getInstallationToken(org?: string): Promise<string> {
  const installations = await getInstallationMap();

  let installationId: number;

  if (org) {
    const id = installations.get(org.toLowerCase());
    if (!id) {
      throw new Error(
        `GitHub App is not installed on org "${org}". ` +
          `Install the app at: https://github.com/apps/aura-ai-agent/installations/new ` +
          `Available installations: [${Array.from(installations.keys()).join(', ')}]`
      );
    }
    installationId = id;
  } else {
    // No org specified — use the first available installation
    const first = installations.entries().next();
    if (first.done) {
      throw new Error(
        'No GitHub App installations found. ' +
          'Install the app on at least one org: https://github.com/apps/aura-ai-agent/installations/new'
      );
    }
    installationId = first.value[1];
    logger.debug('No org specified, using first available installation', {
      org: first.value[0],
      installationId,
    });
  }

  // Create auth for this specific installation
  const auth = createAppAuth({
    appId: getAppId(),
    privateKey: getPrivateKey(),
    installationId,
  });

  // Get installation token (cached and auto-renewed by @octokit/auth-app)
  const { token } = await auth({ type: 'installation' });

  return token;
}

/**
 * Check if GitHub App authentication is configured.
 * Returns true if GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY are set.
 */
export function isGitHubAppConfigured(): boolean {
  return !!(process.env.GITHUB_APP_ID && process.env.GITHUB_APP_PRIVATE_KEY);
}

/**
 * Force refresh the installation cache.
 * Useful after installing the app on a new org.
 */
export async function refreshInstallationCache(): Promise<void> {
  installationCache = null;
  await getInstallationMap();
}
