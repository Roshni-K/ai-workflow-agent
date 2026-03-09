import crypto from 'crypto';

/**
 * Generates a stable chunk ID based on file path, index, and content hash
 * @param filePath - The path to the file
 * @param indexOrStart - The chunk index or start position
 * @param contentOrEnd - The content of the chunk or end position
 * @returns A unique, stable chunk ID
 */
export function generateChunkId(
  filePath: string,
  indexOrStart: number,
  contentOrEnd: string | number
): string {
  const cleanPath = filePath.replace(/[^a-zA-Z0-9]/g, '_');

  // Handle position-based ID (start/end)
  if (typeof contentOrEnd === 'number') {
    const hash = crypto
      .createHash('md5')
      .update(`${filePath}:${indexOrStart}:${contentOrEnd}`)
      .digest('hex')
      .substring(0, 8);
    return `${cleanPath}_${indexOrStart}_${contentOrEnd}_${hash}`;
  }

  // Handle content-based ID (index/content)
  const contentHash = crypto
    .createHash('md5')
    .update(contentOrEnd)
    .digest('hex')
    .substring(0, 8);
  return `${cleanPath}_${indexOrStart}_${contentHash}`;
}
