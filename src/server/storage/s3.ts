import type { ObjectStorage, PutVersionResult, StoredFile } from './types.js'

/**
 * Placeholder for a future S3-compatible adapter (AWS S3, MinIO, Cloudflare R2).
 * The REST and MCP layers only depend on ObjectStorage, so swapping this in
 * later does not change the public API.
 */
export class S3Storage implements ObjectStorage {
  constructor(_options: { bucket: string; region?: string; endpoint?: string }) {}

  async putVersion(_artifactId: string, _versionId: string, _files: StoredFile[]): Promise<PutVersionResult> {
    throw new Error('S3 storage is not implemented yet. Use local disk (DATA_DIR).')
  }

  async readFile(_storagePath: string, _relativePath: string): Promise<Buffer | null> {
    throw new Error('S3 storage is not implemented yet. Use local disk (DATA_DIR).')
  }

  async listFiles(_storagePath: string): Promise<string[]> {
    throw new Error('S3 storage is not implemented yet. Use local disk (DATA_DIR).')
  }

  async deleteArtifact(_artifactId: string): Promise<void> {
    throw new Error('S3 storage is not implemented yet. Use local disk (DATA_DIR).')
  }
}
