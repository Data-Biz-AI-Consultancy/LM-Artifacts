import type { Context } from 'hono'
import { resolveRestUser } from './auth.js'
import { config, originHost } from './env.js'
import { HttpError, notFound, unauthorized } from './errors.js'
import { CONTENT_CSP, mimeFor } from './mime.js'
import {
  artifactByShareToken,
  getArtifactRow,
  readHostedFile,
  roleFor,
  touchActivity,
} from './services.js'
import { verifyViewToken } from './urls.js'

export function isContentHost(c: Context): boolean {
  if (!config.contentOrigin) return true
  const host = (c.req.header('x-forwarded-host') || c.req.header('host') || '').split(',')[0]?.trim()
  return host === originHost(config.contentOrigin)
}

export function isAppHost(c: Context): boolean {
  if (!config.contentOrigin) return true
  const host = (c.req.header('x-forwarded-host') || c.req.header('host') || '').split(',')[0]?.trim()
  return host === originHost(config.appOrigin)
}

function contentHeaders(contentType: string): Record<string, string> {
  return {
    'Content-Type': contentType,
    'Content-Security-Policy': CONTENT_CSP,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'private, no-store',
  }
}

function fileResponse(bytes: Buffer, contentType: string): Response {
  return new Response(bytes, { status: 200, headers: contentHeaders(contentType) })
}

function requiredParam(c: Context, name: string): string {
  const value = c.req.param(name)
  if (!value) throw notFound()
  return value
}

async function serveArtifactPath(c: Context, artifactId: string, relativePath: string) {
  if (config.contentOrigin && !isContentHost(c)) {
    throw notFound()
  }

  const artifact = getArtifactRow(artifactId)
  const share = c.req.query('share')
  const viewToken = c.req.query('vt')

  let allowed = false
  if (share && artifact.visibility === 'link' && artifact.shareToken === share) {
    allowed = true
  } else if (viewToken && verifyViewToken(viewToken, artifact.id)) {
    allowed = true
  } else {
    const user = await resolveRestUser(c)
    if (user && roleFor(user, artifact)) allowed = true
    else if (!user) throw unauthorized()
  }

  if (!allowed) throw notFound('Artifact not found')

  const file = await readHostedFile(artifact, relativePath)
  if (!file) throw notFound('File not found')
  touchActivity(artifact)
  return fileResponse(file.bytes, mimeFor(file.path))
}

export async function handleContent(c: Context) {
  const id = requiredParam(c, 'id')
  const prefix = `/c/${id}`
  const relative = c.req.path.startsWith(prefix) ? c.req.path.slice(prefix.length).replace(/^\/+/, '') : ''
  if (!relative && !c.req.path.endsWith('/')) {
    const url = new URL(c.req.url)
    url.pathname = `${url.pathname}/`
    return c.redirect(url.pathname + url.search, 302)
  }
  return serveArtifactPath(c, id, relative)
}

export async function handleShareRaw(c: Context, relativePath = 'index.html') {
  const token = requiredParam(c, 'shareToken')
  const artifact = artifactByShareToken(token)
  if (!artifact) throw notFound('Share link not found')
  const file = await readHostedFile(artifact, relativePath)
  if (!file) throw notFound('File not found')
  touchActivity(artifact)
  return fileResponse(file.bytes, mimeFor(file.path))
}

export async function handleShareContentAlias(c: Context) {
  const token = requiredParam(c, 'shareToken')
  const artifact = artifactByShareToken(token)
  if (!artifact) throw notFound('Share link not found')
  const prefix = `/c/s/${token}`
  const relative = (c.req.path.startsWith(prefix) ? c.req.path.slice(prefix.length).replace(/^\/+/, '') : '') || 'index.html'
  const file = await readHostedFile(artifact, relative)
  if (!file) throw notFound('File not found')
  touchActivity(artifact)
  return fileResponse(file.bytes, mimeFor(file.path))
}

export function contentError(c: Context, error: unknown) {
  if (error instanceof HttpError) {
    return c.json({ error: error.message }, error.status as 400)
  }
  console.error(error)
  return c.json({ error: 'Internal server error' }, 500)
}
