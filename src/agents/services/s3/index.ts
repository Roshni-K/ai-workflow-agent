import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { logger } from '@/agents/utils/logger';

// Types
export interface S3Config {
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  keyPrefix?: string;
}

export interface S3Object<T = unknown> {
  data: T;
  etag?: string;
  lastModified?: Date;
}

export interface PutObjectOptions {
  contentType?: string;
  ifMatch?: string;
}

export interface GetObjectOptions {
  parseJson?: boolean;
}

// State
let client: S3Client | null = null;
let config: S3Config | null = null;

function ensureInitialized(): { client: S3Client; config: S3Config } {
  if (!client || !config) {
    throw new Error('S3 not initialized. Call initialize() first.');
  }
  return { client, config };
}

function isNotFoundError(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === 'object' &&
    'name' in error &&
    (error.name === 'NoSuchKey' || error.name === 'NotFound')
  );
}

function isPreconditionFailedError(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === 'object' &&
    'name' in error &&
    error.name === 'PreconditionFailed'
  );
}

// Initialization
function initialize(cfg: S3Config): void {
  if (!client) {
    const normalizedPrefix = cfg.keyPrefix
      ? (cfg.keyPrefix.endsWith('/') ? cfg.keyPrefix : `${cfg.keyPrefix}/`)
      : undefined;

    config = { ...cfg, keyPrefix: normalizedPrefix };
    client = new S3Client({
      region: cfg.region,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
    });
    logger.info('S3 initialized', { bucket: cfg.bucket, region: cfg.region, keyPrefix: normalizedPrefix });
  }
}

export function initializeFromEnv(keyPrefix: string): boolean {
  const bucket = process.env.AWS_INDEX_STATE_BUCKET;
  const accessKeyId = process.env.AWS_S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_S3_SECRET_ACCESS_KEY;
  const region = process.env.AWS_REGION || 'us-east-1';

  if (!bucket || !accessKeyId || !secretAccessKey) {
    return false;
  }

  initialize({
    bucket,
    region,
    accessKeyId,
    secretAccessKey,
    keyPrefix,
  });

  return true;
}

export function getBucket(): string {
  return ensureInitialized().config.bucket;
}

export function buildKey(key: string, includeEnv = true): string {
  const { keyPrefix } = ensureInitialized().config;
  return `${keyPrefix || ''}${includeEnv ? `${process.env.NODE_ENV || 'development'}/` : ''}${key}`;
}

// Operations
export async function get<T = unknown>(
  key: string,
  options: GetObjectOptions = {}
): Promise<S3Object<T> | null> {
  const { client, config } = ensureInitialized();
  const { parseJson = true } = options;

  try {
    const response = await client.send(
      new GetObjectCommand({ Bucket: config.bucket, Key: key })
    );

    const bodyString = await response.Body?.transformToString();
    if (bodyString === undefined) return null;

    const data: T = parseJson ? JSON.parse(bodyString) : (bodyString as unknown as T);

    return {
      data,
      etag: response.ETag?.replace(/"/g, ''),
      lastModified: response.LastModified,
    };
  } catch (error: unknown) {
    if (isNotFoundError(error)) {
      return null;
    }
    logger.error('S3 get failed', { error, key });
    throw new Error(`S3 get failed: ${error instanceof Error ? error.message : 'Unknown'}`);
  }
}

export async function put<T = unknown>(
  key: string,
  data: T,
  options: PutObjectOptions = {}
): Promise<{ etag?: string }> {
  const { client, config } = ensureInitialized();
  const { contentType = 'application/json', ifMatch } = options;

  try {
    const body = typeof data === 'string' ? data : JSON.stringify(data);

    const response = await client.send(
      new PutObjectCommand({
        Bucket: config.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        ...(ifMatch && { IfMatch: `"${ifMatch}"` }),
      })
    );

    const etag = response.ETag?.replace(/"/g, '');
    return { etag };
  } catch (error: unknown) {
    if (isPreconditionFailedError(error)) {
      throw new Error('Object modified by another process. Retry with latest version.');
    }
    logger.error('S3 put failed', { error, key });
    throw new Error(`S3 put failed: ${error instanceof Error ? error.message : 'Unknown'}`);
  }
}

