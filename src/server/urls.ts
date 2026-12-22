import type { ArtifactVisibility } from '@lm-artifacts/shared'
import { hmacHex, safeEqualHex } from './crypto.js'
import { config } from './env.js'

const VIEW_TTL_MS = 60 * 60 * 1000

export function contentBase(): string {
  return config.contentOrigin || config.appOrigin
}

export function hostedContentUrl(artifactId: string, query?: Record<string, string>): string {
  const url = new URL(`${contentBase()}/c/${artifactId}/`)
  if (query) {
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value)
  }
  return url.toString()
}

export function sharePageUrl(shareToken: string): string {
  return `${config.appOrigin}/s/${shareToken}`
}

export function shareRawUrl(shareToken: string): string {
  return `${config.appOrigin}/s/${shareToken}/raw`
}

export function mintViewToken(artifactId: string, userId: string): string {
  const exp = Date.now() + VIEW_TTL_MS
  const payload = `${artifactId}.${userId}.${exp}`
  return `${payload}.${hmacHex(config.sessionSecret, payload)}`
}

export function verifyViewToken(token: string, artifactId: string): boolean {
  const parts = token.split('.')
  if (parts.length !== 4) return false
  const [id, userId, expRaw, sig] = parts
  if (id !== artifactId || !userId || !expRaw || !sig) return false
  const exp = Number(expRaw)
  if (!Number.isFinite(exp) || exp < Date.now()) return false
  const payload = `${id}.${userId}.${expRaw}`
  return safeEqualHex(sig, hmacHex(config.sessionSecret, payload))
}

export function viewUrlFor(opts: {
  artifactId: string
  visibility: ArtifactVisibility
  shareToken: string | null
  userId?: string
}): string {
  if (opts.visibility === 'link' && opts.shareToken) {
    return hostedContentUrl(opts.artifactId, { share: opts.shareToken })
  }
  if (opts.userId) {
    return hostedContentUrl(opts.artifactId, { vt: mintViewToken(opts.artifactId, opts.userId) })
  }
  return hostedContentUrl(opts.artifactId)
}
