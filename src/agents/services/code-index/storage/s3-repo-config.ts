import { logger } from '@/agents/utils/logger';
import * as s3 from '@/agents/services/s3';

export interface RepoConfigEntry {
  name: string;
  url: string;
  branch?: string;
  lastIndexed?: string;
  indexComplete?: boolean;
  jobId?: string;
}

export interface RepoConfigData {
  repos: RepoConfigEntry[];
  lastUpdated: string;
}

export class S3RepoConfigStorage {
  private getS3Key(): string {
    return s3.buildKey('repos.json');
  }

  async loadConfig(): Promise<RepoConfigData | null> {
    const key = this.getS3Key();

    try {
      logger.info('Loading repo config from S3', { bucket: s3.getBucket(), key });

      const result = await s3.get<RepoConfigData>(key);

      if (!result) {
        logger.info('No existing repo config found in S3', { key });
        return null;
      }

      logger.info('Loaded repo config from S3', {
        key,
        repoCount: result.data.repos.length,
        lastUpdated: result.data.lastUpdated,
      });

      return result.data;
    } catch (error: unknown) {
      logger.error('Failed to load repo config from S3', { error, key });
      return null;
    }
  }

  async saveConfig(repos: RepoConfigEntry[]): Promise<void> {
    const key = this.getS3Key();

    const config: RepoConfigData = {
      repos,
      lastUpdated: new Date().toISOString(),
    };

    try {
      logger.info('Saving repo config to S3', {
        bucket: s3.getBucket(),
        key,
        repoCount: repos.length,
      });

      await s3.put(key, config, {
        contentType: 'application/json',
      });

      logger.info('Successfully saved repo config to S3', { key });
    } catch (error: unknown) {
      logger.error('Failed to save repo config to S3', { error, key });
    }
  }

  async addOrUpdateRepo(repo: RepoConfigEntry): Promise<void> {
    try {
      const config = await this.loadConfig();
      const repos = config?.repos || [];

      const existingIndex = repos.findIndex((r) => r.name === repo.name);

      if (existingIndex >= 0) {
        repos[existingIndex] = {
          ...repos[existingIndex],
          ...repo,
          lastIndexed: new Date().toISOString(),
        };
        logger.info('Updating existing repo in config', { repoName: repo.name });
      } else {
        repos.push({
          ...repo,
          lastIndexed: new Date().toISOString(),
        });
        logger.info('Adding new repo to config', { repoName: repo.name });
      }

      await this.saveConfig(repos);
    } catch (error) {
      logger.error('Failed to add/update repo in config', { error, repoName: repo.name });
    }
  }

  async markIndexingStarted(name: string, url: string, branch: string, jobId: string): Promise<void> {
    try {
      const config = await this.loadConfig();
      const repos = config?.repos || [];

      const existingIndex = repos.findIndex((r) => r.name === name);

      if (existingIndex >= 0) {
        repos[existingIndex] = {
          ...repos[existingIndex],
          url,
          branch,
          indexComplete: false,
          jobId,
        };
      } else {
        repos.push({
          name,
          url,
          branch,
          indexComplete: false,
          jobId,
        });
      }

      await this.saveConfig(repos);
      logger.info('Marked indexing started in S3', { name, jobId });
    } catch (error) {
      logger.error('Failed to mark indexing started in S3', { error, name });
    }
  }

  async markIndexingComplete(name: string): Promise<void> {
    try {
      const config = await this.loadConfig();
      const repos = config?.repos || [];

      const existingIndex = repos.findIndex((r) => r.name === name);

      if (existingIndex >= 0) {
        repos[existingIndex].indexComplete = true;
        delete repos[existingIndex].jobId;
        repos[existingIndex].lastIndexed = new Date().toISOString();
        await this.saveConfig(repos);
        logger.info('Marked indexing complete in S3', { name });
      }
    } catch (error) {
      logger.error('Failed to mark indexing complete in S3', { error, name });
    }
  }

  async getIncompleteRepos(): Promise<RepoConfigEntry[]> {
    try {
      const config = await this.loadConfig();
      if (!config) return [];

      return config.repos.filter(r => r.indexComplete === false);
    } catch (error) {
      logger.error('Failed to get incomplete repos from S3', { error });
      return [];
    }
  }
}

export function createS3RepoConfigStorage(): S3RepoConfigStorage | null {
  try {
    const keyPrefix = 'aura/index-states';
    const initialized = s3.initializeFromEnv(keyPrefix);

    if (!initialized) {
      logger.info('S3 service not available - repo config storage disabled');
      return null;
    }

    return new S3RepoConfigStorage();
  } catch (error) {
    logger.error('Failed to create S3 repo config storage', { error });
    return null;
  }
}
