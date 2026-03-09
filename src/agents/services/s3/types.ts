/**
 * S3 Service Type Definitions
 */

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
  ifMatch?: string; // ETag for optimistic locking
}

export interface GetObjectOptions {
  parseJson?: boolean;
}

export interface HeadObjectResult {
  exists: boolean;
  etag?: string;
  lastModified?: Date;
}

export interface S3OperationResult {
  success: boolean;
  etag?: string;
  error?: string;
}
