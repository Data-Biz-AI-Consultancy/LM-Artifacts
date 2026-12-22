import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { computeExpiresAt, daysRemaining } from '@lm-artifacts/shared'

const here = dirname(fileURLToPath(import.meta.url))
const serverRoot = join(here, '..')
const port = 18000 + Math.floor(Math.random() * 1000)
const dataDir = mkdtempSync(join(tmpdir(), 'lm-artifacts-smoke-'))
const origin = `http://127.0.0.1:${port}`

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

async function waitForHealth(): Promise<void> {
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${origin}/health`)
      if (res.ok) return
    } catch {
      /* retry */
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  throw new Error('Server did not become healthy')
}

async function main() {
  const expires = computeExpiresAt('2026-01-01T00:00:00.000Z', 7)
  assert(expires === '2026-01-08T00:00:00.000Z', 'computeExpiresAt helper failed')
  assert(daysRemaining(null) === null, 'daysRemaining(null) should be null')

  const child = spawn('npx', ['tsx', 'index.ts'], {
    cwd: serverRoot,
    env: {
      ...process.env,
      PORT: String(port),
      APP_ORIGIN: origin,
      DATA_DIR: dataDir,
      SESSION_SECRET: 'smoke-test-secret',
      CONTENT_ORIGIN: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  let logs = ''
  child.stdout?.on('data', (chunk) => {
    logs += String(chunk)
  })
  child.stderr?.on('data', (chunk) => {
    logs += String(chunk)
  })

  try {
    await waitForHealth()

    const signup = await fetch(`${origin}/api/v1/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@example.com', password: 'password1', name: 'Admin' }),
    })
    const signupBody = await signup.json()
    assert(signup.ok, `signup failed: ${JSON.stringify(signupBody)}`)
    assert(signupBody.user?.role === 'admin', 'first user should be admin')
    const cookie = signup.headers.getSetCookie?.().join('; ') || signup.headers.get('set-cookie') || ''
    assert(cookie.includes('lm_session='), 'signup should set lm_session cookie')

    const created = await fetch(`${origin}/api/v1/artifacts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ title: 'Smoke', html: '<!doctype html><title>Smoke</title><h1>Hello</h1>' }),
    })
    const artifact = await created.json()
    assert(created.ok, `create artifact failed: ${JSON.stringify(artifact)}`)
    assert(artifact.id, 'artifact id missing')

    const content = await fetch(`${origin}/c/${artifact.id}/`, {
      headers: { Cookie: cookie },
    })
    const html = await content.text()
    assert(content.ok, `content fetch failed: ${content.status} ${html}`)
    assert(html.includes('Hello'), 'content html mismatch')
    const csp = content.headers.get('content-security-policy') || ''
    assert(csp.includes('sandbox'), `missing sandbox CSP: ${csp}`)
    assert(content.headers.get('x-content-type-options') === 'nosniff', 'missing nosniff')

    const markdownRes = await fetch(`${origin}/api/v1/artifacts/${artifact.id}/markdown`, {
      headers: { Cookie: cookie },
    })
    const markdown = await markdownRes.text()
    assert(markdownRes.ok, `markdown download failed: ${markdownRes.status} ${markdown}`)
    assert(markdown.includes('# Hello') || markdown.includes('Hello'), `markdown mismatch: ${markdown}`)
    assert((markdownRes.headers.get('content-type') || '').includes('text/markdown'), 'markdown content-type missing')

    const linkRes = await fetch(`${origin}/api/v1/artifacts/${artifact.id}/link`, {
      method: 'POST',
      headers: { Cookie: cookie },
    })
    const linkBody = await linkRes.json()
    assert(linkRes.ok && linkBody.shareToken, `share link failed: ${JSON.stringify(linkBody)}`)
    const publicMarkdownRes = await fetch(`${origin}/api/v1/public/shares/${linkBody.shareToken}/markdown`)
    const publicMarkdown = await publicMarkdownRes.text()
    assert(publicMarkdownRes.ok, `public markdown failed: ${publicMarkdownRes.status} ${publicMarkdown}`)
    assert(publicMarkdown.includes('# Hello') || publicMarkdown.includes('Hello'), `public markdown mismatch: ${publicMarkdown}`)

    const tokenRes = await fetch(`${origin}/api/v1/tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'smoke' }),
    })
    const tokenBody = await tokenRes.json()
    assert(tokenRes.ok && tokenBody.token, `token create failed: ${JSON.stringify(tokenBody)}`)

    const mcp = await fetch(`${origin}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${tokenBody.token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'smoke', version: '0.0.1' },
        },
      }),
    })
    const mcpText = await mcp.text()
    assert(mcp.ok, `MCP initialize failed: ${mcp.status} ${mcpText}`)
    assert(mcpText.includes('lm-artifacts') || mcpText.includes('serverInfo'), `unexpected MCP body: ${mcpText}`)

    console.log('smoke ok')
    console.log(
      JSON.stringify(
        {
          signup: signup.status,
          artifactId: artifact.id,
          contentStatus: content.status,
          csp,
          mcpStatus: mcp.status,
        },
        null,
        2,
      ),
    )
  } catch (error) {
    console.error(logs)
    throw error
  } finally {
    child.kill('SIGTERM')
    rmSync(dataDir, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
