import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'

const here = dirname(fileURLToPath(import.meta.url))

function findRepoRoot(start: string): string {
  let dir = start
  for (let i = 0; i < 8; i++) {
    if (existsSync(join(dir, 'src/server/package.json')) && existsSync(join(dir, 'src/shared/package.json'))) {
      return dir
    }
    const parent = resolve(dir, '..')
    if (parent === dir) break
    dir = parent
  }
  return resolve(start, here.endsWith(`${join('src', 'server', 'dist')}`) ? '../../..' : '../..')
}

export const repoRoot = findRepoRoot(here)
export const serverRoot = join(repoRoot, 'src/server')

function loadDotEnv(): void {
  for (const file of [join(repoRoot, '.env'), join(process.cwd(), '.env')]) {
    if (!existsSync(file)) continue
    const text = readFileSync(file, 'utf8')
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim()
      if (!line || line.startsWith('#')) continue
      const eq = line.indexOf('=')
      if (eq <= 0) continue
      const key = line.slice(0, eq).trim()
      let value = line.slice(eq + 1).trim()
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1)
      }
      if (process.env[key] === undefined) process.env[key] = value
    }
  }
}

loadDotEnv()

function envString(name: string, fallback = ''): string {
  const value = process.env[name]
  return value == null || value === '' ? fallback : value
}

function envInt(name: string, fallback: number): number {
  const raw = process.env[name]
  if (raw == null || raw === '') return fallback
  const n = Number.parseInt(raw, 10)
  return Number.isFinite(n) ? n : fallback
}

function resolveDataDir(raw: string): string {
  if (isAbsolute(raw)) return raw
  return resolve(repoRoot, raw)
}

const sessionSecret = envString('SESSION_SECRET')
if (!sessionSecret) {
  console.warn('SESSION_SECRET is unset; using an ephemeral secret. Sessions survive, but view tokens reset on restart.')
}

export const config = {
  port: envInt('PORT', 8787),
  appOrigin: envString('APP_ORIGIN', 'http://localhost:8787').replace(/\/$/, ''),
  contentOrigin: envString('CONTENT_ORIGIN').replace(/\/$/, ''),
  dataDir: resolveDataDir(envString('DATA_DIR', './data')),
  sessionSecret: sessionSecret || randomBytes(32).toString('hex'),
  corsOrigins: envString('CORS_ORIGINS')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  defaultRetentionDays: envInt('DEFAULT_RETENTION_DAYS', 7),
  maxUploadBytes: envInt('MAX_UPLOAD_BYTES', 10 * 1024 * 1024),
  webDist: envString('WEB_DIST', join(repoRoot, 'src/web/dist')),
}

export function ensureDataDir(): void {
  mkdirSync(config.dataDir, { recursive: true })
  mkdirSync(join(config.dataDir, 'artifacts'), { recursive: true })
}

export function originHost(origin: string): string {
  try {
    return new URL(origin).host
  } catch {
    return origin.replace(/^https?:\/\//, '')
  }
}

export function cookieSecure(): boolean {
  return config.appOrigin.startsWith('https://')
}
