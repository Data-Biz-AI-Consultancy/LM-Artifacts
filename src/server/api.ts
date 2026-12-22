import { Hono } from 'hono'
import { getCookie } from 'hono/cookie'
import {
  createSession,
  createToken,
  deleteToken,
  destroySession,
  getSettings,
  listTokens,
  login,
  requireAdmin,
  requireRestUser,
  SESSION_COOKIE,
  setSessionCookie,
  clearSessionCookie,
  signup,
  updateSettings,
} from './auth.js'
import { markdownFilename } from '@lm-artifacts/shared'
import { badRequest } from './errors.js'
import { readJson } from './http.js'
import {
  addShare,
  createArtifact,
  createFolder,
  deleteArtifact,
  deleteFolder,
  disableLink,
  enableLink,
  extendArtifact,
  getArtifact,
  getArtifactHtml,
  getArtifactMarkdown,
  publicShareMarkdown,
  listArtifacts,
  listArtifactVersions,
  listFolders,
  listShares,
  parseHtmlUpload,
  publicShareDetail,
  putArtifactContent,
  removeShare,
  sanitizeAssetPath,
  transferArtifact,
  updateArtifact,
  updateFolder,
} from './services.js'
import type { StoredFile } from './storage/types.js'

export const api = new Hono()

api.post('/auth/signup', async (c) => {
  const body = await readJson<{ email?: string; password?: string; name?: string }>(c)
  const user = await signup({
    email: body.email ?? '',
    password: body.password ?? '',
    name: body.name ?? '',
  })
  const token = createSession(user.id)
  setSessionCookie(c, token)
  return c.json({ user })
})

api.post('/auth/login', async (c) => {
  const body = await readJson<{ email?: string; password?: string }>(c)
  const user = await login({ email: body.email ?? '', password: body.password ?? '' })
  const token = createSession(user.id)
  setSessionCookie(c, token)
  return c.json({ user })
})

api.post('/auth/logout', async (c) => {
  destroySession(getCookie(c, SESSION_COOKIE))
  clearSessionCookie(c)
  return c.json({ ok: true })
})

api.get('/me', async (c) => {
  const user = await requireRestUser(c)
  const settings = getSettings()
  return c.json({
    user,
    settings: {
      defaultRetentionDays: settings.defaultRetentionDays,
      allowSignup: settings.allowSignup,
    },
  })
})

api.get('/settings', async (c) => {
  const user = await requireRestUser(c)
  requireAdmin(user)
  return c.json(getSettings())
})

api.patch('/settings', async (c) => {
  const user = await requireRestUser(c)
  requireAdmin(user)
  const body = await readJson<{
    defaultRetentionDays?: number
    allowSignup?: boolean
    maxUploadBytes?: number
  }>(c)
  return c.json(updateSettings(body))
})

api.get('/tokens', async (c) => {
  const user = await requireRestUser(c)
  return c.json({ tokens: listTokens(user.id) })
})

api.post('/tokens', async (c) => {
  const user = await requireRestUser(c)
  const body = await readJson<{ name?: string }>(c)
  return c.json(createToken(user.id, body.name?.trim() || 'API token'))
})

api.delete('/tokens/:id', async (c) => {
  const user = await requireRestUser(c)
  deleteToken(user.id, c.req.param('id'))
  return c.body(null, 204)
})

api.get('/folders', async (c) => {
  const user = await requireRestUser(c)
  const parentId = c.req.query('parentId')
  return c.json({ folders: listFolders(user, parentId) })
})

api.post('/folders', async (c) => {
  const user = await requireRestUser(c)
  const body = await readJson<{ name?: string; parentId?: string | null }>(c)
  return c.json(createFolder(user, { name: body.name ?? '', parentId: body.parentId }), 201)
})

api.patch('/folders/:id', async (c) => {
  const user = await requireRestUser(c)
  const body = await readJson<{ name?: string; parentId?: string | null }>(c)
  return c.json(updateFolder(user, c.req.param('id'), body))
})

api.delete('/folders/:id', async (c) => {
  const user = await requireRestUser(c)
  deleteFolder(user, c.req.param('id'))
  return c.body(null, 204)
})

api.get('/artifacts', async (c) => {
  const user = await requireRestUser(c)
  const folderId = c.req.query('folderId')
  const q = c.req.query('q')
  const scope = c.req.query('scope')
  return c.json({
    artifacts: listArtifacts(user, {
      folderId,
      q,
      scope: scope === 'shared' ? 'shared' : 'mine',
    }),
  })
})

api.post('/artifacts', async (c) => {
  const user = await requireRestUser(c)
  const body = await readJson<{
    title?: string
    html?: string
    folderId?: string | null
    retentionDays?: number | null
  }>(c)
  const artifact = await createArtifact(user, {
    title: body.title ?? '',
    html: body.html ?? '',
    folderId: body.folderId,
    retentionDays: body.retentionDays,
  })
  return c.json(artifact, 201)
})

api.get('/artifacts/:id', async (c) => {
  const user = await requireRestUser(c)
  return c.json(await getArtifact(user, c.req.param('id')))
})

api.patch('/artifacts/:id', async (c) => {
  const user = await requireRestUser(c)
  const body = await readJson<{
    title?: string
    folderId?: string | null
    retentionDays?: number | null
    visibility?: 'private' | 'link'
  }>(c)
  return c.json(await updateArtifact(user, c.req.param('id'), body))
})

api.delete('/artifacts/:id', async (c) => {
  const user = await requireRestUser(c)
  await deleteArtifact(user, c.req.param('id'))
  return c.body(null, 204)
})

async function filesFromPut(c: { req: { header: (name: string) => string | undefined; text: () => Promise<string>; parseBody: (opts?: { all?: boolean }) => Promise<Record<string, unknown>> } }): Promise<StoredFile[]> {
  const contentType = c.req.header('content-type') ?? ''
  if (contentType.includes('multipart/form-data')) {
    const body = await c.req.parseBody({ all: true })
    const files: StoredFile[] = []
    for (const [key, value] of Object.entries(body)) {
      const items = Array.isArray(value) ? value : [value]
      for (const item of items) {
        if (item instanceof File) {
          const buf = Buffer.from(await item.arrayBuffer())
          const name = item.name || key
          const path = name === 'index.html' || key === 'index.html' || key === 'html' ? 'index.html' : sanitizeAssetPath(name)
          files.push({ path, data: buf })
        } else if (typeof item === 'string' && (key === 'html' || key === 'index.html')) {
          files.push({ path: 'index.html', data: Buffer.from(item, 'utf8') })
        }
      }
    }
    if (!files.some((file) => file.path === 'index.html')) {
      throw badRequest('Multipart upload must include index.html')
    }
    return files
  }
  const html = await c.req.text()
  return parseHtmlUpload(html)
}

api.put('/artifacts/:id/content', async (c) => {
  const user = await requireRestUser(c)
  const files = await filesFromPut(c)
  return c.json(await putArtifactContent(user, c.req.param('id'), files))
})

api.get('/artifacts/:id/content', async (c) => {
  const user = await requireRestUser(c)
  const html = await getArtifactHtml(user, c.req.param('id'))
  return c.body(html, 200, { 'Content-Type': 'text/html; charset=utf-8' })
})

api.get('/artifacts/:id/markdown', async (c) => {
  const user = await requireRestUser(c)
  const file = await getArtifactMarkdown(user, c.req.param('id'))
  return c.body(file.markdown, 200, {
    'Content-Type': 'text/markdown; charset=utf-8',
    'Content-Disposition': `attachment; filename="${markdownFilename(file.title)}"`,
  })
})

api.get('/artifacts/:id/versions', async (c) => {
  const user = await requireRestUser(c)
  return c.json({ versions: listArtifactVersions(user, c.req.param('id')) })
})

api.post('/artifacts/:id/extend', async (c) => {
  const user = await requireRestUser(c)
  let days: number | undefined
  const contentType = c.req.header('content-type') ?? ''
  if (contentType.includes('application/json')) {
    const body = await readJson<{ days?: number }>(c)
    days = body.days
  }
  return c.json(await extendArtifact(user, c.req.param('id'), days))
})

api.post('/artifacts/:id/transfer', async (c) => {
  const user = await requireRestUser(c)
  const body = await readJson<{ email?: string }>(c)
  return c.json(await transferArtifact(user, c.req.param('id'), body.email ?? ''))
})

api.get('/artifacts/:id/shares', async (c) => {
  const user = await requireRestUser(c)
  return c.json(listShares(user, c.req.param('id')))
})

api.post('/artifacts/:id/shares', async (c) => {
  const user = await requireRestUser(c)
  const body = await readJson<{ email?: string; role?: 'viewer' | 'editor' }>(c)
  return c.json(addShare(user, c.req.param('id'), body.email ?? '', body.role ?? 'viewer'), 201)
})

api.delete('/artifacts/:id/shares/:shareId', async (c) => {
  const user = await requireRestUser(c)
  removeShare(user, c.req.param('id'), c.req.param('shareId'))
  return c.body(null, 204)
})

api.post('/artifacts/:id/link', async (c) => {
  const user = await requireRestUser(c)
  return c.json(enableLink(user, c.req.param('id')))
})

api.delete('/artifacts/:id/link', async (c) => {
  const user = await requireRestUser(c)
  disableLink(user, c.req.param('id'))
  return c.body(null, 204)
})

api.get('/public/shares/:shareToken', async (c) => {
  return c.json(await publicShareDetail(c.req.param('shareToken')))
})

api.get('/public/shares/:shareToken/markdown', async (c) => {
  const file = await publicShareMarkdown(c.req.param('shareToken'))
  return c.body(file.markdown, 200, {
    'Content-Type': 'text/markdown; charset=utf-8',
    'Content-Disposition': `attachment; filename="${markdownFilename(file.title)}"`,
  })
})

api.get('/s/:shareToken', async (c) => {
  return c.json(await publicShareDetail(c.req.param('shareToken')))
})

api.get('/shares/:shareToken', async (c) => {
  return c.json(await publicShareDetail(c.req.param('shareToken')))
})
