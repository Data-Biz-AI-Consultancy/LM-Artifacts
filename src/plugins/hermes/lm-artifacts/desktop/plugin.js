/**
 * LM-Artifacts Desktop gallery.
 *
 * Plain uncompiled ESM. Imports only @hermes/plugin-sdk, react, and
 * react/jsx-runtime. External pages render in SandboxedFrame, never a webview.
 */

import {
  Badge,
  Button,
  CopyButton,
  EmptyState,
  ErrorState,
  GlyphSpinner,
  host,
  Input,
  ROUTES_AREA,
  SandboxedFrame,
  SearchField,
  SIDEBAR_NAV_AREA
} from '@hermes/plugin-sdk'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const PLUGIN_ID = 'lm-artifacts'
const ROUTE = '/lm-artifacts'
const DEFAULT_ORIGIN = 'http://localhost:8787'
const STORAGE_ORIGIN = 'instanceUrl'
const STORAGE_TOKEN = 'apiToken'

function normalizeOrigin(value) {
  const trimmed = String(value || '').trim().replace(/\/+$/, '')
  return trimmed || DEFAULT_ORIGIN
}

function asArray(value, keys) {
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object') {
    for (const key of keys) {
      if (Array.isArray(value[key])) return value[key]
    }
  }
  return []
}

function pick(record, keys) {
  if (!record || typeof record !== 'object') return undefined
  for (const key of keys) {
    const value = record[key]
    if (value !== undefined && value !== null && value !== '') return value
  }
  return undefined
}

function absolutize(origin, maybeUrl) {
  if (!maybeUrl || typeof maybeUrl !== 'string') return ''
  const trimmed = maybeUrl.trim()
  if (!trimmed) return ''
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  if (trimmed.startsWith('/')) return `${origin}${trimmed}`
  return `${origin}/${trimmed}`
}

function artifactViewUrl(origin, artifact) {
  const direct = pick(artifact, ['viewUrl', 'view_url', 'hostedUrl', 'hosted_url', 'url'])
  const resolved = absolutize(origin, direct)
  if (resolved) return resolved
  const id = pick(artifact, ['id'])
  return id ? `${origin}/c/${encodeURIComponent(String(id))}/` : ''
}

function artifactShareUrl(origin, artifact) {
  const share = pick(artifact, ['shareUrl', 'share_url'])
  return absolutize(origin, share) || artifactViewUrl(origin, artifact)
}

function daysRemaining(artifact) {
  const days = pick(artifact, ['daysRemaining', 'days_remaining'])
  if (typeof days === 'number' && Number.isFinite(days)) return days
  const retention = pick(artifact, ['retentionDays', 'retention_days'])
  if (retention == null && (days == null || days === '')) return null
  const expires = pick(artifact, ['expiresAt', 'expires_at'])
  if (!expires) return typeof days === 'number' ? days : null
  const ms = Date.parse(String(expires))
  if (Number.isNaN(ms)) return null
  return Math.ceil((ms - Date.now()) / 86_400_000)
}

function expiryLabel(artifact) {
  const days = daysRemaining(artifact)
  const retention = pick(artifact, ['retentionDays', 'retention_days'])
  if (days == null && retention == null) return 'Never expires'
  if (days == null) return 'Expiry unknown'
  if (days < 0) return 'Never expires'
  if (days === 0) return 'Expires today'
  if (days === 1) return '1 day left'
  return `${days} days left`
}

function errorMessage(status, body, fallback) {
  if (body && typeof body === 'object') {
    const candidate = body.error ?? body.message ?? body.detail
    if (typeof candidate === 'string' && candidate.trim()) return candidate
  }
  if (status === 0) return 'Could not reach the LM-Artifacts instance. Check the URL and that the server is running.'
  if (status === 401) return 'The API token was rejected. Create a token in Drive settings and paste it here.'
  if (status === 403) return 'This token cannot list artifacts on that instance.'
  if (status === 404) return 'The artifacts API was not found at that URL.'
  if (status >= 500) return 'The LM-Artifacts server had a problem. Try again in a moment.'
  return fallback
}

async function fetchArtifacts(origin, token) {
  const url = `${origin}/api/v1/artifacts`
  let response
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`
      }
    })
  } catch {
    const error = new Error(errorMessage(0, null, 'Request failed'))
    error.status = 0
    throw error
  }

  const text = await response.text()
  let body = null
  if (text) {
    try {
      body = JSON.parse(text)
    } catch {
      body = text
    }
  }

  if (!response.ok) {
    const error = new Error(
      errorMessage(response.status, body, response.statusText || 'Request failed')
    )
    error.status = response.status
    throw error
  }

  return asArray(body, ['artifacts', 'items', 'data']).map((item) =>
    item && typeof item === 'object' ? item : { id: String(item), title: String(item) }
  )
}

function ArtifactsPage({ storage, os }) {
  const [originDraft, setOriginDraft] = useState(() =>
    normalizeOrigin(storage.get(STORAGE_ORIGIN, DEFAULT_ORIGIN))
  )
  const [tokenDraft, setTokenDraft] = useState(() => String(storage.get(STORAGE_TOKEN, '') || ''))
  const [origin, setOrigin] = useState(() => normalizeOrigin(storage.get(STORAGE_ORIGIN, DEFAULT_ORIGIN)))
  const [token, setToken] = useState(() => String(storage.get(STORAGE_TOKEN, '') || ''))
  const [query, setQuery] = useState('')
  const [artifacts, setArtifacts] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [previewError, setPreviewError] = useState('')
  const [reloadNonce, setReloadNonce] = useState(0)

  const persistAndApply = useCallback(() => {
    const nextOrigin = normalizeOrigin(originDraft)
    const nextToken = String(tokenDraft || '').trim()
    storage.set(STORAGE_ORIGIN, nextOrigin)
    storage.set(STORAGE_TOKEN, nextToken)
    setOrigin(nextOrigin)
    setToken(nextToken)
    setOriginDraft(nextOrigin)
    setTokenDraft(nextToken)
    setReloadNonce((value) => value + 1)
  }, [originDraft, storage, tokenDraft])

  const load = useCallback(async () => {
    if (!token) {
      setArtifacts([])
      setSelectedId(null)
      setError('Paste an API token from the Drive settings page, then save.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const list = await fetchArtifacts(origin, token)
      setArtifacts(list)
      setSelectedId((current) => {
        if (current && list.some((item) => String(item.id) === String(current))) return current
        return list[0] ? String(list[0].id) : null
      })
    } catch (err) {
      setArtifacts([])
      setSelectedId(null)
      setError(err instanceof Error ? err.message : 'Could not list artifacts.')
    } finally {
      setLoading(false)
    }
  }, [origin, token])

  useEffect(() => {
    void load()
  }, [load, reloadNonce])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return artifacts
    return artifacts.filter((item) => String(item.title || item.id || '').toLowerCase().includes(needle))
  }, [artifacts, query])

  const selected = artifacts.find((item) => String(item.id) === String(selectedId)) || null
  const previewUrl = selected ? artifactViewUrl(origin, selected) : ''
  const shareUrl = selected ? artifactShareUrl(origin, selected) : ''

  const openDrive = async () => {
    const ok = await os.openExternal(origin)
    if (!ok) host.notify({ kind: 'warning', message: 'Could not open the Drive UI in a browser.' })
  }

  return jsxs('div', {
    className: 'flex h-full min-h-0 flex-col gap-3 p-4 text-sm',
    children: [
      jsxs('div', {
        className: 'flex flex-wrap items-end gap-2',
        children: [
          jsxs('label', {
            className: 'flex min-w-56 flex-1 flex-col gap-1',
            children: [
              jsx('span', { className: 'text-(--ui-text-tertiary)', children: 'Instance URL' }),
              jsx(Input, {
                value: originDraft,
                placeholder: DEFAULT_ORIGIN,
                onChange: (event) => setOriginDraft(event.target.value)
              })
            ]
          }),
          jsxs('label', {
            className: 'flex min-w-56 flex-1 flex-col gap-1',
            children: [
              jsx('span', { className: 'text-(--ui-text-tertiary)', children: 'API token' }),
              jsx(Input, {
                type: 'password',
                value: tokenDraft,
                placeholder: 'Paste a Drive API token',
                autoComplete: 'off',
                onChange: (event) => setTokenDraft(event.target.value)
              })
            ]
          }),
          jsx(Button, {
            type: 'button',
            onClick: () => {
              persistAndApply()
            },
            children: 'Save'
          }),
          jsx(Button, {
            type: 'button',
            variant: 'secondary',
            onClick: () => {
              persistAndApply()
            },
            children: 'Refresh'
          }),
          jsx(Button, {
            type: 'button',
            variant: 'secondary',
            onClick: () => void openDrive(),
            children: 'Open Drive UI'
          })
        ]
      }),
      jsx('p', {
        className: 'text-(--ui-text-tertiary)',
        children:
          'The token stays in this plugin’s Desktop storage. Agent chats use the gateway MCP connection instead. Default retention is 7 days of inactivity.'
      }),
      error
        ? jsx(ErrorState, {
            title: 'Could not load artifacts',
            description: error,
            children: jsx(Button, {
              type: 'button',
              onClick: () => void load(),
              children: 'Retry'
            })
          })
        : jsxs('div', {
            className: 'flex min-h-0 flex-1 gap-3',
            children: [
              jsxs('div', {
                className: 'flex w-72 shrink-0 flex-col gap-2',
                children: [
                  jsx(SearchField, {
                    value: query,
                    placeholder: 'Search artifacts',
                    onChange: (value) => setQuery(String(value || ''))
                  }),
                  loading
                    ? jsx('div', {
                        className: 'flex items-center gap-2 text-(--ui-text-tertiary)',
                        children: [jsx(GlyphSpinner, {}), 'Loading artifacts…']
                      })
                    : filtered.length === 0
                      ? jsx(EmptyState, {
                          title: artifacts.length === 0 ? 'No artifacts yet' : 'No matches',
                          description:
                            artifacts.length === 0
                              ? 'Ask Hermes to publish an HTML page, or open the Drive UI to upload one.'
                              : 'Try a different search.'
                        })
                      : jsx('div', {
                          className: 'min-h-0 flex-1 overflow-auto rounded-md border border-(--ui-stroke-secondary)',
                          children: filtered.map((item) => {
                            const id = String(item.id)
                            const active = id === String(selectedId)
                            return jsxs(
                              'button',
                              {
                                type: 'button',
                                className: `flex w-full flex-col gap-1 border-b border-(--ui-stroke-secondary) px-3 py-2 text-left ${
                                  active ? 'bg-(--ui-bg-secondary)' : ''
                                }`,
                                onClick: () => {
                                  setPreviewError('')
                                  setSelectedId(id)
                                },
                                children: [
                                  jsx('span', {
                                    className: 'truncate font-medium',
                                    children: item.title || id
                                  }),
                                  jsx(Badge, { variant: 'muted', children: expiryLabel(item) })
                                ]
                              },
                              id
                            )
                          })
                        })
                ]
              }),
              jsxs('div', {
                className: 'flex min-h-0 min-w-0 flex-1 flex-col gap-2',
                children: selected
                  ? [
                      jsxs('div', {
                        className: 'flex flex-wrap items-center gap-2',
                        children: [
                          jsx('div', {
                            className: 'min-w-0 flex-1 truncate font-medium',
                            children: selected.title || selected.id
                          }),
                          jsx(Badge, { variant: 'muted', children: expiryLabel(selected) }),
                          shareUrl
                            ? jsx(CopyButton, { text: shareUrl, label: 'Copy link' })
                            : null,
                          previewUrl
                            ? jsx(Button, {
                                type: 'button',
                                variant: 'secondary',
                                onClick: async () => {
                                  const ok = await os.openExternal(previewUrl)
                                  if (!ok) {
                                    host.notify({
                                      kind: 'warning',
                                      message: 'Could not open the hosted page.'
                                    })
                                  }
                                },
                                children: 'Open hosted page'
                              })
                            : null
                        ]
                      }),
                      previewError
                        ? jsx(ErrorState, {
                            title: 'Preview failed',
                            description: previewError
                          })
                        : previewUrl
                          ? jsx(SandboxedFrame, {
                              src: previewUrl,
                              title: String(selected.title || 'Artifact preview'),
                              className: 'min-h-0 w-full flex-1 rounded-md border border-(--ui-stroke-secondary)',
                              onError: () =>
                                setPreviewError(
                                  'The hosted page could not be loaded in the sandboxed preview. Confirm APP_ORIGIN is reachable from this machine.'
                                )
                            })
                          : jsx(EmptyState, {
                              title: 'No hosted URL',
                              description: 'This artifact did not include a view or share URL.'
                            })
                    ]
                  : jsx(EmptyState, {
                      title: 'Select an artifact',
                      description: 'Choose a page from the list to preview the hosted URL.'
                    })
              })
            ]
          })
    ]
  })
}

export default {
  id: PLUGIN_ID,
  name: 'LM-Artifacts',
  register(ctx) {
    ctx.register({
      id: 'page',
      area: ROUTES_AREA,
      data: { path: ROUTE },
      render: () => jsx(ArtifactsPage, { storage: ctx.storage, os: ctx.os })
    })
    ctx.register({
      id: 'nav',
      area: SIDEBAR_NAV_AREA,
      data: { path: ROUTE, label: 'Artifacts', codicon: 'preview' }
    })
  }
}
