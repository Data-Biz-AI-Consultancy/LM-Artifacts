import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import type { User } from '@lm-artifacts/shared'
import type { Context } from 'hono'
import * as z from 'zod/v4'
import { resolveMcpUser } from './auth.js'
import { HttpError } from './errors.js'
import {
  addShare,
  createArtifact,
  createFolder,
  deleteArtifact,
  disableLink,
  enableLink,
  extendArtifact,
  getArtifact,
  listArtifacts,
  listFolders,
  listShares,
  putArtifactContent,
  parseHtmlUpload,
  removeShare,
  transferArtifact,
  updateArtifact,
} from './services.js'

function textResult(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  }
}

function errorResult(error: unknown) {
  const message = error instanceof HttpError ? error.message : error instanceof Error ? error.message : 'Tool failed'
  return {
    isError: true,
    content: [{ type: 'text' as const, text: message }],
  }
}

async function runTool(fn: () => Promise<unknown> | unknown) {
  try {
    return textResult(await fn())
  } catch (error) {
    return errorResult(error)
  }
}

function publishLinks(artifact: {
  id: string
  title: string
  viewUrl: string
  shareUrl: string | null
  expiresAt: string | null
  daysRemaining: number | null
}) {
  return {
    id: artifact.id,
    title: artifact.title,
    hostedUrl: artifact.viewUrl,
    viewUrl: artifact.viewUrl,
    shareUrl: artifact.shareUrl,
    expiresAt: artifact.expiresAt,
    daysRemaining: artifact.daysRemaining,
  }
}

export function createMcpServer(user: User): McpServer {
  const server = new McpServer({
    name: 'lm-artifacts',
    version: '0.1.0',
  })

  server.registerTool(
    'whoami',
    { description: 'Return the authenticated LM-Artifacts user' },
    async () => runTool(() => ({ user })),
  )

  server.registerTool(
    'list_artifacts',
    {
      description: 'List artifacts owned by or shared with the current user',
      inputSchema: {
        folderId: z.string().optional(),
        q: z.string().optional(),
        scope: z.enum(['mine', 'shared']).optional(),
      },
    },
    async ({ folderId, q, scope }) =>
      runTool(() => ({ artifacts: listArtifacts(user, { folderId, q, scope }) })),
  )

  server.registerTool(
    'get_artifact',
    {
      description: 'Get artifact metadata, hosted URL, and HTML',
      inputSchema: { id: z.string() },
    },
    async ({ id }) => runTool(async () => {
      const artifact = await getArtifact(user, id)
      return { ...artifact, ...publishLinks(artifact) }
    }),
  )

  server.registerTool(
    'create_artifact',
    {
      description: 'Create an HTML artifact and return hosted and share URLs plus expiry',
      inputSchema: {
        title: z.string(),
        html: z.string(),
        folderId: z.string().nullable().optional(),
        retentionDays: z.number().int().positive().nullable().optional(),
      },
    },
    async ({ title, html, folderId, retentionDays }) =>
      runTool(async () => {
        const artifact = await createArtifact(user, { title, html, folderId, retentionDays })
        return { ...publishLinks(artifact), artifact }
      }),
  )

  server.registerTool(
    'update_artifact',
    {
      description: 'Update artifact title, HTML, folder, retention, or visibility',
      inputSchema: {
        id: z.string(),
        title: z.string().optional(),
        html: z.string().optional(),
        folderId: z.string().nullable().optional(),
        retentionDays: z.number().int().positive().nullable().optional(),
        visibility: z.enum(['private', 'link']).optional(),
      },
    },
    async ({ id, title, html, folderId, retentionDays, visibility }) =>
      runTool(async () => {
        if (html !== undefined) {
          await putArtifactContent(user, id, parseHtmlUpload(html))
        }
        const artifact = await updateArtifact(user, id, { title, folderId, retentionDays, visibility })
        return { ...publishLinks(artifact), artifact }
      }),
  )

  server.registerTool(
    'delete_artifact',
    {
      description: 'Delete an artifact you own',
      inputSchema: { id: z.string() },
    },
    async ({ id }) =>
      runTool(async () => {
        await deleteArtifact(user, id)
        return { ok: true }
      }),
  )

  server.registerTool(
    'list_folders',
    {
      description: 'List folders, optionally under a parent',
      inputSchema: { parentId: z.string().nullable().optional() },
    },
    async ({ parentId }) => runTool(() => ({ folders: listFolders(user, parentId ?? '') })),
  )

  server.registerTool(
    'create_folder',
    {
      description: 'Create a folder',
      inputSchema: {
        name: z.string(),
        parentId: z.string().nullable().optional(),
      },
    },
    async ({ name, parentId }) => runTool(() => createFolder(user, { name, parentId })),
  )

  server.registerTool(
    'move_artifact',
    {
      description: 'Move an artifact into a folder or to the root',
      inputSchema: {
        id: z.string(),
        folderId: z.string().nullable(),
      },
    },
    async ({ id, folderId }) => runTool(() => updateArtifact(user, id, { folderId })),
  )

  server.registerTool(
    'share_artifact',
    {
      description: 'Share an artifact with a user, or enable a public link when email is omitted',
      inputSchema: {
        id: z.string(),
        email: z.string().optional(),
        role: z.enum(['viewer', 'editor']).optional(),
        link: z.boolean().optional(),
      },
    },
    async ({ id, email, role, link }) =>
      runTool(() => {
        if (link || !email) return enableLink(user, id)
        return addShare(user, id, email, role ?? 'viewer')
      }),
  )

  server.registerTool(
    'unshare_artifact',
    {
      description: 'Revoke a user share or disable the public link',
      inputSchema: {
        id: z.string(),
        shareId: z.string().optional(),
        link: z.boolean().optional(),
      },
    },
    async ({ id, shareId, link }) =>
      runTool(() => {
        if (link || !shareId) {
          disableLink(user, id)
          return { ok: true }
        }
        removeShare(user, id, shareId)
        return { ok: true }
      }),
  )

  server.registerTool(
    'list_shares',
    {
      description: 'List people and link sharing for an artifact',
      inputSchema: { id: z.string() },
    },
    async ({ id }) => runTool(() => listShares(user, id)),
  )

  server.registerTool(
    'transfer_ownership',
    {
      description: 'Transfer artifact ownership to another user by email',
      inputSchema: {
        id: z.string(),
        email: z.string(),
      },
    },
    async ({ id, email }) => runTool(() => transferArtifact(user, id, email)),
  )

  server.registerTool(
    'set_retention',
    {
      description: 'Set inactivity retention in days, or null to keep forever',
      inputSchema: {
        id: z.string(),
        retentionDays: z.number().int().positive().nullable(),
      },
    },
    async ({ id, retentionDays }) => runTool(() => updateArtifact(user, id, { retentionDays })),
  )

  server.registerTool(
    'extend_artifact',
    {
      description: 'Bump artifact activity and optionally set retention days',
      inputSchema: {
        id: z.string(),
        days: z.number().int().positive().optional(),
      },
    },
    async ({ id, days }) => runTool(() => extendArtifact(user, id, days)),
  )

  server.registerPrompt(
    'publish_artifact',
    {
      description: 'Instructions for publishing an HTML artifact to LM-Artifacts',
    },
    async () => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              'Publish HTML to LM-Artifacts with create_artifact or update_artifact.',
              'Return the hosted URL, share/view URL, expiresAt, and daysRemaining to the user.',
              'Prefer a complete HTML document. After publishing, mention how many days remain before inactivity expiry.',
              'Use share_artifact to invite a user or enable a link. Use extend_artifact to keep a file alive.',
            ].join(' '),
          },
        },
      ],
    }),
  )

  return server
}

export async function handleMcp(c: Context) {
  const user = resolveMcpUser(c)
  if (!user) {
    return c.json({ error: 'MCP requires Authorization: Bearer <api_token>' }, 401)
  }
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  const server = createMcpServer(user)
  await server.connect(transport)
  return transport.handleRequest(c.req.raw)
}
