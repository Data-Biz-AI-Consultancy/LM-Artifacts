export type StoredFile = {
  path: string
  data: Buffer
}

export type PutVersionResult = {
  storagePath: string
  size: number
}

/**
 * Artifact bytes live behind this interface.
 * v1 ships a local disk adapter. An S3-compatible adapter (MinIO, R2, AWS)
 * can be added later without changing the REST or MCP APIs.
 */
export interface ObjectStorage {
  putVersion(artifactId: string, versionId: string, files: StoredFile[]): Promise<PutVersionResult>
  readFile(storagePath: string, relativePath: string): Promise<Buffer | null>
  listFiles(storagePath: string): Promise<string[]>
  deleteArtifact(artifactId: string): Promise<void>
}
