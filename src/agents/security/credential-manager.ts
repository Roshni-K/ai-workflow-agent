// Secure credential management for AURA

import { readFile } from 'fs/promises';
import { resolve } from 'path';
import { createSecurityError } from '@/agents/utils/errors';

export interface Credentials {
  googleServiceAccount?: GoogleServiceAccountCredentials;
  geminiApiKey?: string;
  openaiApiKey?: string;
  anthropicApiKey?: string;
}

export interface GoogleServiceAccountCredentials {
  type: string;
  project_id: string;
  private_key_id: string;
  private_key: string;
  client_email: string;
  client_id: string;
  auth_uri: string;
  token_uri: string;
  auth_provider_x509_cert_url: string;
  client_x509_cert_url: string;
}

export class SecureCredentialManager {
  private credentials: Credentials = {};
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      await this.loadCredentials();
      this.initialized = true;
    } catch (error) {
      throw createSecurityError(
        `Failed to initialize credential manager: ${error instanceof Error ? error.message : String(error)}`,
        { originalError: error }
      );
    }
  }

  private async loadCredentials(): Promise<void> {
    // Load from environment variables
    this.credentials.geminiApiKey = process.env.GEMINI_API_KEY;
    this.credentials.openaiApiKey = process.env.OPENAI_API_KEY;
    this.credentials.anthropicApiKey = process.env.ANTHROPIC_API_KEY;
    // Load Google Service Account credentials
    const serviceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    if (serviceAccountPath) {
      await this.loadGoogleServiceAccount(serviceAccountPath);
    }
    // else {
    //   // Try to load from local gcp_creds.json file
    //   const localCredsPath = join(process.cwd(), 'gcp_creds.json');
    //   try {
    //     await this.loadGoogleServiceAccount(localCredsPath);
    //     // Set the environment variable so Google Auth Library can find it
    //     process.env.GOOGLE_APPLICATION_CREDENTIALS = localCredsPath;
    //     console.log('🔐 Loaded GCP credentials from local gcp_creds.json file');
    //   } catch {
    //     // It's okay if the file doesn't exist, just continue
    //     console.log('ℹ️  No gcp_creds.json file found in project root');
    //   }
    // }

    // Validate that we have at least one LLM provider configured
    const hasGemini = this.credentials.geminiApiKey || this.credentials.googleServiceAccount;
    if (!hasGemini && !this.credentials.openaiApiKey && !this.credentials.anthropicApiKey) {
      throw new Error('No LLM provider credentials found. Please configure at least one provider.');
    }

    // GitHub auth is handled by GitHub App installation tokens (see src/lib/github-app-auth.ts)
    // and user OAuth tokens (via NextAuth) — not stored in credential manager
  }

  private async loadGoogleServiceAccount(credentialsPath: string): Promise<void> {
    try {
      const resolvedPath = resolve(credentialsPath);
      const credentialsContent = await readFile(resolvedPath, 'utf-8');
      const parsedCredentials = JSON.parse(credentialsContent) as GoogleServiceAccountCredentials;

      // Validate required fields
      const requiredFields = [
        'type',
        'project_id',
        'private_key_id',
        'private_key',
        'client_email',
        'client_id',
        'auth_uri',
        'token_uri',
      ];

      for (const field of requiredFields) {
        if (!(field in parsedCredentials)) {
          throw new Error(`Missing required field in service account credentials: ${field}`);
        }
      }

      this.credentials.googleServiceAccount = parsedCredentials;
    } catch (error) {
      throw createSecurityError(
        `Failed to load Google Service Account credentials from ${credentialsPath}: ${error instanceof Error ? error.message : String(error)}`,
        { credentialsPath, originalError: error }
      );
    }
  }

  getGeminiApiKey(): string {
    this.ensureInitialized();
    if (!this.credentials.geminiApiKey) {
      throw createSecurityError('Gemini API key not available');
    }
    return this.credentials.geminiApiKey;
  }

  getOpenAIApiKey(): string {
    this.ensureInitialized();
    if (!this.credentials.openaiApiKey) {
      throw createSecurityError('OpenAI API key not available');
    }
    return this.credentials.openaiApiKey;
  }

  getAnthropicApiKey(): string {
    this.ensureInitialized();
    if (!this.credentials.anthropicApiKey) {
      throw createSecurityError('Anthropic API key not available');
    }
    return this.credentials.anthropicApiKey;
  }

  getGoogleServiceAccount(): GoogleServiceAccountCredentials {
    this.ensureInitialized();
    if (!this.credentials.googleServiceAccount) {
      throw createSecurityError('Google Service Account credentials not available');
    }
    return this.credentials.googleServiceAccount;
  }

  hasProvider(provider: 'gemini' | 'vertexai' | 'openai' | 'anthropic'): boolean {
    this.ensureInitialized();
    switch (provider) {
      case 'gemini':
      case 'vertexai':
        return !!this.credentials.googleServiceAccount;
      case 'openai':
        return !!this.credentials.openaiApiKey;
      case 'anthropic':
        return !!this.credentials.anthropicApiKey;
      default:
        return false;
    }
  }

  getAvailableProviders(): Array<'gemini' | 'vertexai' | 'openai' | 'anthropic'> {
    this.ensureInitialized();
    const providers: Array<'gemini' | 'vertexai' | 'openai' | 'anthropic'> = [];

    if (this.credentials.googleServiceAccount) {
      providers.push('vertexai');
      providers.push('gemini'); // Keep for backward compatibility
    }
    if (this.credentials.openaiApiKey) providers.push('openai');
    if (this.credentials.anthropicApiKey) providers.push('anthropic');

    return providers;
  }

  getCredentials(): Credentials {
    this.ensureInitialized();
    return this.credentials;
  }

  private ensureInitialized(): void {
    if (!this.initialized) {
      throw createSecurityError('Credential manager not initialized. Call initialize() first.');
    }
  }
}

// Singleton instance
export const credentialManager = new SecureCredentialManager();
