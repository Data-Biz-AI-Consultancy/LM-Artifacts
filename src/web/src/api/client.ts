import type {
  Artifact,
  ArtifactShare,
  ArtifactVersion,
  CreateLinkResponse,
  CreateTokenResponse,
  Folder,
  ListArtifactsQuery,
  MeResponse,
  ApiTokenRecord,
} from './types'

export class ApiError extends Error {
  status: number
  body: unknown

  constructor(status: number, message: string, body?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

function messageFromBody(status: number, body: unknown, fallback: string): string {
  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>
    const candidate = record.error ?? record.message ?? record.detail
    if (typeof candidate === 'string' && candidate.trim()) return candidate
  }
  if (status === 0) return 'Could not reach the server. It may still be starting.'
  if (status === 401) return 'Please sign in to continue.'
  if (status === 403) return 'You do not have permission to do that.'
  if (status === 404) return 'That item was not found.'
  if (status === 502 || status === 503 || status === 504) {
    return 'Could not reach the server. It may still be starting.'
  }
  if (status >= 500) {
    const looksLikeApiError =
      body && typeof body === 'object' && ('error' in body || 'message' in body || 'detail' in body)
    if (!looksLikeApiError) return 'Could not reach the server. It may still be starting.'
    return 'The server had a problem. Try again in a moment.'
  }
  return fallback
}

export function isBackendUnavailable(error: unknown): boolean {
  if (!isApiError(error)) return false
  if (error.status === 0 || error.status === 502 || error.status === 503 || error.status === 504) return true
  if (error.status >= 500) {
    const body = error.body
    const looksLikeApiError =
      body && typeof body === 'object' && ('error' in body || 'message' in body || 'detail' in body)
    return !looksLikeApiError
  }
  return false
}

async function parseBody(response: Response): Promise<unknown> {
  const text = await response.text()
  if (!text) return null
  const contentType = response.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) {
    try {
      return JSON.parse(text) as unknown
    } catch {
      return text
    }
  }
  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  let response: Response
  try {
    response = await fetch(path, {
      ...init,
      headers,
      credentials: 'include',
    })
  } catch {
    throw new ApiError(0, 'Could not reach the server. It may still be starting.')
  }

  if (response.status === 204) {
    return undefined as T
  }

  const body = await parseBody(response)
  if (!response.ok) {
    throw new ApiError(
      response.status,
      messageFromBody(response.status, body, response.statusText || 'Request failed'),
      body,
    )
  }
  return body as T
}

export async function apiText(path: string, init: RequestInit = {}): Promise<string> {
  let response: Response
  try {
    response = await fetch(path, {
      ...init,
      credentials: 'include',
    })
  } catch {
    throw new ApiError(0, 'Could not reach the server. It may still be starting.')
  }

  const text = await response.text()
  if (!response.ok) {
    let body: unknown = text
    try {
      body = JSON.parse(text) as unknown
    } catch {
      /* keep text */
    }
    throw new ApiError(
      response.status,
      messageFromBody(response.status, body, response.statusText || 'Request failed'),
      body,
    )
  }
  return text
}

function asArray<T>(value: unknown, keys: string[]): T[] {
  if (Array.isArray(value)) return value as T[]
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    for (const key of keys) {
      if (Array.isArray(record[key])) return record[key] as T[]
    }
  }
  return []
}

export const authApi = {
  signup: (payload: { email: string; password: string; name: string }) =>
    api<MeResponse | { user: MeResponse['user'] }>('/api/v1/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    api<MeResponse | { user: MeResponse['user'] }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () => api<void>('/api/v1/auth/logout', { method: 'POST' }),
  me: () => api<MeResponse>('/api/v1/me'),
}

export const tokensApi = {
  list: async () => asArray<ApiTokenRecord>(await api<unknown>('/api/v1/tokens'), ['tokens', 'items', 'data']),
  create: (payload?: { name?: string }) =>
    api<CreateTokenResponse>('/api/v1/tokens', {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),
  remove: (id: string) => api<void>(`/api/v1/tokens/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}

export const foldersApi = {
  list: async (parentId?: string | null) => {
    const params = new URLSearchParams()
    if (parentId) params.set('parentId', parentId)
    else params.set('parentId', '')
    const query = params.toString()
    return asArray<Folder>(await api<unknown>(`/api/v1/folders?${query}`), ['folders', 'items', 'data'])
  },
  create: (payload: { name: string; parentId?: string | null }) =>
    api<Folder>('/api/v1/folders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  update: (id: string, payload: { name?: string; parentId?: string | null }) =>
    api<Folder>(`/api/v1/folders/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  remove: (id: string) => api<void>(`/api/v1/folders/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}

function unwrapArtifact(value: unknown): Artifact {
  if (value && typeof value === 'object' && 'artifact' in value) {
    return (value as { artifact: Artifact }).artifact
  }
  return value as Artifact
}

export const artifactsApi = {
  list: async (query: ListArtifactsQuery = {}) => {
    const params = new URLSearchParams()
    if (query.folderId !== undefined && query.folderId !== null) params.set('folderId', query.folderId)
    if (query.q) params.set('q', query.q)
    if (query.scope) params.set('scope', query.scope)
    const suffix = params.toString()
    return asArray<Artifact>(
      await api<unknown>(`/api/v1/artifacts${suffix ? `?${suffix}` : ''}`),
      ['artifacts', 'items', 'data'],
    )
  },
  create: async (payload: { title: string; html: string; folderId?: string | null; retentionDays?: number | null }) =>
    unwrapArtifact(
      await api<unknown>('/api/v1/artifacts', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    ),
  get: async (id: string) => unwrapArtifact(await api<unknown>(`/api/v1/artifacts/${encodeURIComponent(id)}`)),
  update: async (id: string, payload: Partial<Pick<Artifact, 'title' | 'folderId' | 'retentionDays' | 'visibility'>>) =>
    unwrapArtifact(
      await api<unknown>(`/api/v1/artifacts/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    ),
  remove: (id: string) => api<void>(`/api/v1/artifacts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  getMarkdown: (id: string) => apiText(`/api/v1/artifacts/${encodeURIComponent(id)}/markdown`),
  getContent: async (id: string) => {
    const text = await apiText(`/api/v1/artifacts/${encodeURIComponent(id)}/content`)
    try {
      const parsed = JSON.parse(text) as unknown
      if (parsed && typeof parsed === 'object' && 'html' in parsed) {
        return String((parsed as { html: unknown }).html ?? '')
      }
    } catch {
      /* raw HTML */
    }
    return text
  },
  putContent: (id: string, html: string) =>
    api<Artifact | void>(`/api/v1/artifacts/${encodeURIComponent(id)}/content`, {
      method: 'PUT',
      headers: { 'Content-Type': 'text/html' },
      body: html,
    }),
  versions: async (id: string) =>
    asArray<ArtifactVersion>(
      await api<unknown>(`/api/v1/artifacts/${encodeURIComponent(id)}/versions`),
      ['versions', 'items', 'data'],
    ),
  extend: async (id: string, days?: number) =>
    unwrapArtifact(
      await api<unknown>(`/api/v1/artifacts/${encodeURIComponent(id)}/extend`, {
        method: 'POST',
        body: JSON.stringify(days == null ? {} : { days }),
      }),
    ),
  transfer: (id: string, email: string) =>
    api<Artifact | void>(`/api/v1/artifacts/${encodeURIComponent(id)}/transfer`, {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  shares: async (id: string) =>
    asArray<ArtifactShare>(
      await api<unknown>(`/api/v1/artifacts/${encodeURIComponent(id)}/shares`),
      ['shares', 'items', 'data'],
    ),
  addShare: (id: string, payload: { email: string; role: 'viewer' | 'editor' }) =>
    api<ArtifactShare>(`/api/v1/artifacts/${encodeURIComponent(id)}/shares`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  removeShare: (id: string, shareId: string) =>
    api<void>(`/api/v1/artifacts/${encodeURIComponent(id)}/shares/${encodeURIComponent(shareId)}`, {
      method: 'DELETE',
    }),
  createLink: (id: string) =>
    api<CreateLinkResponse>(`/api/v1/artifacts/${encodeURIComponent(id)}/link`, { method: 'POST' }),
  deleteLink: (id: string) =>
    api<void>(`/api/v1/artifacts/${encodeURIComponent(id)}/link`, { method: 'DELETE' }),
}

export async function fetchPublicShareMarkdown(shareToken: string): Promise<string> {
  return apiText(`/api/v1/public/shares/${encodeURIComponent(shareToken)}/markdown`)
}

export async function fetchPublicShare(shareToken: string): Promise<Artifact | null> {
  const paths = [
    `/api/v1/public/shares/${encodeURIComponent(shareToken)}`,
    `/api/v1/public/s/${encodeURIComponent(shareToken)}`,
    `/api/v1/s/${encodeURIComponent(shareToken)}`,
    `/api/v1/shares/${encodeURIComponent(shareToken)}`,
  ]
  for (const path of paths) {
    try {
      return unwrapArtifact(await api<unknown>(path))
    } catch (error) {
      if (isApiError(error) && (error.status === 404 || error.status === 405)) continue
      if (isBackendUnavailable(error)) throw error
      if (isApiError(error) && error.status === 401) continue
      continue
    }
  }
  return null
}

export function previewSrc(artifact: Pick<Artifact, 'id' | 'viewUrl'> | null, fallbackId?: string): string {
  if (artifact?.viewUrl) return artifact.viewUrl
  const id = artifact?.id ?? fallbackId
  return id ? `/c/${id}/` : 'about:blank'
}

export function publicPreviewSrc(shareToken: string, artifact?: Artifact | null): string {
  if (artifact?.viewUrl) return artifact.viewUrl
  if (artifact?.id) return `/c/${encodeURIComponent(artifact.id)}/?share=${encodeURIComponent(shareToken)}`
  return `/s/${encodeURIComponent(shareToken)}/raw`
}
