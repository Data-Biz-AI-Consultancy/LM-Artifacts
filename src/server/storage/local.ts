import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, normalize, relative, resolve, sep } from 'node:path'
import type { ObjectStorage, PutVersionResult, StoredFile } from './types.js'

function assertSafeRelative(relativePath: string): string {
  const cleaned = relativePath.replaceAll('\\', '/').replace(/^\/+/, '')
  if (!cleaned || cleaned.includes('\0')) {
    throw new Error('Invalid file path')
  }
  const parts = cleaned.split('/')
  if (parts.some((part) => part === '..' || part === '')) {
    throw new Error('Invalid file path')
  }
  return parts.join('/')
}

export class LocalDiskStorage implements ObjectStorage {
  constructor(private readonly rootDir: string) {}

  private artifactDir(artifactId: string): string {
    return join(this.rootDir, 'artifacts', artifactId)
  }

  private versionDir(artifactId: string, versionId: string): string {
    return join(this.artifactDir(artifactId), versionId)
  }

  async putVersion(artifactId: string, versionId: string, files: StoredFile[]): Promise<PutVersionResult> {
    const dir = this.versionDir(artifactId, versionId)
    await mkdir(dir, { recursive: true })
    let size = 0
    for (const file of files) {
      const rel = assertSafeRelative(file.path)
      const dest = join(dir, rel)
      await mkdir(dirname(dest), { recursive: true })
      await writeFile(dest, file.data)
      size += file.data.length
    }
    return {
      storagePath: `artifacts/${artifactId}/${versionId}`,
      size,
    }
  }

  private resolveStored(storagePath: string, relativePath: string): string {
    const rel = assertSafeRelative(relativePath)
    const base = resolve(this.rootDir, storagePath)
    const dest = resolve(base, rel)
    const fromBase = relative(base, dest)
    if (fromBase.startsWith('..') || fromBase.includes(`..${sep}`)) {
      throw new Error('Invalid file path')
    }
    return dest
  }

  async readFile(storagePath: string, relativePath: string): Promise<Buffer | null> {
    try {
      const dest = this.resolveStored(storagePath, relativePath || 'index.html')
      return await readFile(dest)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === 'ENOENT' || code === 'EISDIR') return null
      throw error
    }
  }

  async listFiles(storagePath: string): Promise<string[]> {
    const base = resolve(this.rootDir, storagePath)
    const out: string[] = []
    async function walk(dir: string): Promise<void> {
      let entries
      try {
        entries = await readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const entry of entries) {
        const full = join(dir, entry.name)
        if (entry.isDirectory()) await walk(full)
        else out.push(normalize(relative(base, full)).replaceAll('\\', '/'))
      }
    }
    try {
      const info = await stat(base)
      if (!info.isDirectory()) return []
    } catch {
      return []
    }
    await walk(base)
    return out.sort()
  }

  async deleteArtifact(artifactId: string): Promise<void> {
    await rm(this.artifactDir(artifactId), { recursive: true, force: true })
  }
}
