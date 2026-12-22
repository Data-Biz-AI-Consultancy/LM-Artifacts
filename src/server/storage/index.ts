import { join } from 'node:path'
import { config } from '../env.js'
import { LocalDiskStorage } from './local.js'
import type { ObjectStorage } from './types.js'

export type { ObjectStorage, PutVersionResult, StoredFile } from './types.js'
export { LocalDiskStorage } from './local.js'
export { S3Storage } from './s3.js'

export const storage: ObjectStorage = new LocalDiskStorage(config.dataDir)

export function artifactStorageRoot(): string {
  return join(config.dataDir, 'artifacts')
}
