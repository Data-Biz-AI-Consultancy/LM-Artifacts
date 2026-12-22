import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { api } from './api.js'
import { handleContent, handleShareContentAlias, handleShareRaw, isAppHost, isContentHost } from './content.js'
import { config } from './env.js'
import { HttpError } from './errors.js'
import { jsonError } from './http.js'
import { handleMcp } from './mcp.js'
import { mimeFor } from './mime.js'
import { artifactByShareToken } from './services.js'
import { shareRawUrl } from './urls.js'
import { shareViewerHtml } from './viewer.js'

function allowedOrigin(origin: string): boolean {
  const extras = new Set([
    config.appOrigin,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:8080',
    'http://127.0.0.1:8080',
    ...config.corsOrigins,
  ])
  return extras.has(origin)
}

function webIndexPath(): string | null {
  const index = join(config.webDist, 'index.html')
  return existsSync(index) ? index : null
}

function safeWebFile(urlPath: string): string | null {
  const relative = decodeURIComponent(urlPath).replace(/^\/+/, '')
  const resolved = normalize(join(config.webDist, relative))
  if (!resolved.startsWith(config.webDist)) return null
  if (!existsSync(resolved) || !statSync(resolved).isFile()) return null
  return resolved
}

export function createApp() {
  const app = new Hono()

  app.use(
    '*',
    cors({
      origin: (origin) => (allowedOrigin(origin) ? origin : ''),
      credentials: true,
      allowHeaders: [
        'Content-Type',
        'Authorization',
        'mcp-session-id',
        'Last-Event-ID',
        'mcp-protocol-version',
      ],
      exposeHeaders: ['mcp-session-id', 'mcp-protocol-version'],
    }),
  )

  app.onError((error, c) => jsonError(c, error))
  app.notFound((c) => {
    if (c.req.path.startsWith('/api') || c.req.path.startsWith('/mcp') || c.req.path.startsWith('/c/')) {
      return c.json({ error: 'Not found' }, 404)
    }
    return c.json({ error: 'Not found' }, 404)
  })

  app.get('/health', (c) => c.json({ ok: true, status: 'ok' }))

  app.route('/api/v1', api)

  app.all('/mcp', async (c) => {
    if (config.contentOrigin && !isAppHost(c) && isContentHost(c)) {
      throw new HttpError(404, 'Not found')
    }
    return handleMcp(c)
  })

  app.get('/c/s/:shareToken', (c) => handleShareContentAlias(c))
  app.get('/c/s/:shareToken/', (c) => handleShareContentAlias(c))
  app.get('/c/s/:shareToken/*', (c) => handleShareContentAlias(c))

  app.get('/c/:id', (c) => handleContent(c))
  app.get('/c/:id/', (c) => handleContent(c))
  app.get('/c/:id/*', (c) => handleContent(c))

  app.get('/s/:shareToken/raw', (c) => handleShareRaw(c))
  app.get('/s/:shareToken/raw/*', (c) => {
    const rest = c.req.path.split('/raw/')[1] || 'index.html'
    return handleShareRaw(c, rest)
  })

  app.get('/s/:shareToken', async (c) => {
    if (config.contentOrigin && isContentHost(c) && !isAppHost(c)) {
      throw new HttpError(404, 'Not found')
    }
    const token = c.req.param('shareToken')
    const artifact = artifactByShareToken(token)
    if (!artifact) throw new HttpError(404, 'Share link not found')
    const accept = c.req.header('accept') ?? ''
    if (accept.includes('application/json') && !accept.includes('text/html')) {
      const { publicShareDetail } = await import('./services.js')
      return c.json(await publicShareDetail(token))
    }
    const index = webIndexPath()
    const dest = c.req.header('sec-fetch-dest')
    if (index && (dest === 'document' || accept.includes('text/html'))) {
      return c.html(readFileSync(index, 'utf8'))
    }
    return c.html(
      shareViewerHtml({
        title: artifact.title,
        rawUrl: shareRawUrl(token),
      }),
    )
  })

  app.get('*', (c) => {
    if (config.contentOrigin && isContentHost(c) && !isAppHost(c)) {
      return c.json({ error: 'Not found' }, 404)
    }
    const path = c.req.path
    if (
      path.startsWith('/api') ||
      path.startsWith('/mcp') ||
      path.startsWith('/c/') ||
      path.startsWith('/s/') ||
      path === '/health'
    ) {
      return c.json({ error: 'Not found' }, 404)
    }
    const file = safeWebFile(path)
    if (file) {
      const type = mimeFor(file) === 'application/octet-stream' && extname(file) === '.html'
        ? 'text/html; charset=utf-8'
        : mimeFor(file)
      const guessed =
        extname(file) === '.js'
          ? 'text/javascript; charset=utf-8'
          : extname(file) === '.css'
            ? 'text/css; charset=utf-8'
            : extname(file) === '.html'
              ? 'text/html; charset=utf-8'
              : type
      return new Response(readFileSync(file), { status: 200, headers: { 'Content-Type': guessed } })
    }
    const index = webIndexPath()
    if (index && (c.req.header('accept') ?? '').includes('text/html')) {
      return c.html(readFileSync(index, 'utf8'))
    }
    if (index && !path.includes('.')) {
      return c.html(readFileSync(index, 'utf8'))
    }
    return c.json({ error: 'Not found' }, 404)
  })

  return app
}
