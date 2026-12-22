import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { artifactsApi, previewSrc } from '../api/client'
import type { Artifact, ArtifactShare, ArtifactVersion } from '../api/types'
import { AppLayout } from '../components/AppLayout'
import {
  canEdit,
  errorMessage,
  formatDate,
  formatDaysRemaining,
  formatRetention,
  isOwner,
} from '../lib/format'

const PRESETS = [1, 7, 30, 90] as const
const IFRAME_SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups'

export function ArtifactPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [artifact, setArtifact] = useState<Artifact | null>(null)
  const [versions, setVersions] = useState<ArtifactVersion[]>([])
  const [shares, setShares] = useState<ArtifactShare[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [customDays, setCustomDays] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<'viewer' | 'editor'>('viewer')
  const [transferEmail, setTransferEmail] = useState('')
  const [extendDays, setExtendDays] = useState('7')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!id) return
    setError(null)
    try {
      const next = await artifactsApi.get(id)
      setArtifact(next)
      setTitle(next.title ?? '')
      if (next.versions?.length) setVersions(next.versions)
    } catch (err) {
      setArtifact(null)
      setError(errorMessage(err, 'Could not load this artifact.'))
      return
    }

    const [nextVersions, nextShares] = await Promise.allSettled([
      artifactsApi.versions(id),
      artifactsApi.shares(id),
    ])
    if (nextVersions.status === 'fulfilled' && nextVersions.value.length > 0) {
      setVersions(nextVersions.value)
    }
    setShares(nextShares.status === 'fulfilled' ? nextShares.value : [])
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  const editable = canEdit(artifact?.role)
  const owner = isOwner(artifact?.role)
  const src = useMemo(() => previewSrc(artifact, id), [artifact, id])

  async function run(action: () => Promise<void>, success?: string) {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await action()
      if (success) setNotice(success)
      await load()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function saveTitle(event: FormEvent) {
    event.preventDefault()
    if (!artifact || !editable) return
    await run(async () => {
      await artifactsApi.update(artifact.id, { title: title.trim() || artifact.title })
    }, 'Title saved.')
  }

  async function setRetention(days: number | null) {
    if (!artifact || !owner) return
    await run(async () => {
      await artifactsApi.update(artifact.id, { retentionDays: days })
    }, 'Retention updated.')
  }

  async function downloadHtml() {
    if (!artifact) return
    setBusy(true)
    setError(null)
    try {
      const html = artifact.html || (await artifactsApi.getContent(artifact.id))
      const blob = new Blob([html], { type: 'text/html' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${artifact.title || 'artifact'}.html`
      link.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(errorMessage(err, 'Could not download HTML.'))
    } finally {
      setBusy(false)
    }
  }

  async function downloadMarkdown() {
    if (!artifact) return
    setBusy(true)
    setError(null)
    try {
      const markdown = await artifactsApi.getMarkdown(artifact.id)
      const blob = new Blob([markdown], { type: 'text/markdown' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${artifact.title || 'artifact'}.md`
      link.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(errorMessage(err, 'Could not download Markdown.'))
    } finally {
      setBusy(false)
    }
  }

  async function copyLink() {
    if (!artifact) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const created = artifact.shareUrl
        ? { url: artifact.shareUrl, shareToken: '' }
        : await artifactsApi.createLink(artifact.id)
      const url = created.url || `${window.location.origin}/s/${created.shareToken}`
      await load()
      try {
        await navigator.clipboard.writeText(url)
        setNotice('Share link copied.')
      } catch {
        setNotice(`Share link enabled: ${url}`)
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppLayout title={artifact?.title || 'Artifact'}>
      <p className="muted">
        <Link to="/">Back to Drive</Link>
      </p>
      {error ? <div className="banner error">{error}</div> : null}
      {notice ? <div className="banner">{notice}</div> : null}

      {!artifact && !error ? <p className="muted">Loading…</p> : null}

      {artifact ? (
        <div className="artifact-layout">
          <iframe
            className="preview-frame"
            title={artifact.title || 'Artifact preview'}
            src={src}
            sandbox={IFRAME_SANDBOX}
          />
          <div>
            <section className="panel">
              <h2>Details</h2>
              <form className="stack" onSubmit={saveTitle}>
                <div className="field">
                  <label htmlFor="title">Title</label>
                  <input
                    id="title"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    disabled={!editable}
                  />
                </div>
                {editable ? (
                  <button className="btn" type="submit" disabled={busy}>
                    Save title
                  </button>
                ) : null}
              </form>
              <p className="muted">
                {formatDaysRemaining(artifact.daysRemaining, artifact.retentionDays)}
                {artifact.ownerEmail ? ` · ${artifact.ownerEmail}` : ''}
              </p>
              <div className="inline">
                <button type="button" className="btn" onClick={() => void downloadHtml()} disabled={busy}>
                  Download HTML
                </button>
                <button type="button" className="btn" onClick={() => void downloadMarkdown()} disabled={busy}>
                  Download Markdown
                </button>
                {owner ? (
                  <button
                    type="button"
                    className="btn danger"
                    disabled={busy}
                    onClick={() => {
                      if (!window.confirm('Delete this artifact?')) return
                      void run(async () => {
                        await artifactsApi.remove(artifact.id)
                        navigate('/')
                      })
                    }}
                  >
                    Delete
                  </button>
                ) : null}
              </div>
            </section>

            <section className="panel">
              <h2>Retention</h2>
              <p className="muted">Current: {formatRetention(artifact.retentionDays)}</p>
              <div className="chip-row">
                {PRESETS.map((days) => (
                  <button
                    key={days}
                    type="button"
                    className={`chip${artifact.retentionDays === days ? ' active' : ''}`}
                    disabled={!owner || busy}
                    onClick={() => void setRetention(days)}
                  >
                    {days} day{days === 1 ? '' : 's'}
                  </button>
                ))}
                <button
                  type="button"
                  className={`chip${artifact.retentionDays == null ? ' active' : ''}`}
                  disabled={!owner || busy}
                  onClick={() => void setRetention(null)}
                >
                  Never
                </button>
              </div>
              <div className="inline" style={{ marginTop: 10 }}>
                <input
                  type="number"
                  min={1}
                  placeholder="Custom days"
                  value={customDays}
                  onChange={(event) => setCustomDays(event.target.value)}
                  disabled={!owner}
                  style={{ width: 130 }}
                />
                <button
                  type="button"
                  className="btn"
                  disabled={!owner || busy || !customDays}
                  onClick={() => void setRetention(Number(customDays))}
                >
                  Set custom
                </button>
              </div>
              <div className="inline" style={{ marginTop: 10 }}>
                <input
                  type="number"
                  min={1}
                  value={extendDays}
                  onChange={(event) => setExtendDays(event.target.value)}
                  disabled={!owner}
                  style={{ width: 90 }}
                />
                <button
                  type="button"
                  className="btn"
                  disabled={!owner || busy}
                  onClick={() =>
                    void run(async () => {
                      await artifactsApi.extend(artifact.id, Number(extendDays) || undefined)
                    }, 'Retention extended.')
                  }
                >
                  Extend
                </button>
              </div>
            </section>

            <section className="panel">
              <h2>Share</h2>
              <div className="inline">
                <button type="button" className="btn" disabled={!owner || busy} onClick={() => void copyLink()}>
                  Copy link
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={!owner || busy || !artifact.shareUrl}
                  onClick={() =>
                    void run(async () => {
                      await artifactsApi.deleteLink(artifact.id)
                    }, 'Share link turned off.')
                  }
                >
                  Disable link
                </button>
              </div>
              {artifact.shareUrl ? <p className="muted">{artifact.shareUrl}</p> : <p className="muted">No public link yet.</p>}
              {owner ? (
                <form
                  className="stack"
                  style={{ marginTop: 12 }}
                  onSubmit={(event) => {
                    event.preventDefault()
                    void run(async () => {
                      await artifactsApi.addShare(artifact.id, { email: inviteEmail.trim(), role: inviteRole })
                      setInviteEmail('')
                    }, 'Invite sent.')
                  }}
                >
                  <div className="field">
                    <label htmlFor="invite-email">Invite by email</label>
                    <input
                      id="invite-email"
                      type="email"
                      value={inviteEmail}
                      onChange={(event) => setInviteEmail(event.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="invite-role">Role</label>
                    <select
                      id="invite-role"
                      value={inviteRole}
                      onChange={(event) => setInviteRole(event.target.value as 'viewer' | 'editor')}
                    >
                      <option value="viewer">Viewer</option>
                      <option value="editor">Editor</option>
                    </select>
                  </div>
                  <button className="btn primary" type="submit" disabled={busy}>
                    Invite
                  </button>
                </form>
              ) : null}
              <ul className="share-list" style={{ marginTop: 12 }}>
                {shares.map((share) => (
                  <li key={share.id}>
                    <span>
                      {share.email} · {share.role}
                    </span>
                    {owner ? (
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() =>
                          void run(async () => {
                            await artifactsApi.removeShare(artifact.id, share.id)
                          })
                        }
                      >
                        Remove
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>

            {owner ? (
              <section className="panel">
                <h2>Transfer owner</h2>
                <form
                  className="stack"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void run(async () => {
                      await artifactsApi.transfer(artifact.id, transferEmail.trim())
                      setTransferEmail('')
                    }, 'Ownership transferred.')
                  }}
                >
                  <div className="field">
                    <label htmlFor="transfer-email">New owner email</label>
                    <input
                      id="transfer-email"
                      type="email"
                      value={transferEmail}
                      onChange={(event) => setTransferEmail(event.target.value)}
                      required
                    />
                  </div>
                  <button className="btn" type="submit" disabled={busy}>
                    Transfer
                  </button>
                </form>
              </section>
            ) : null}

            <section className="panel">
              <h2>Versions</h2>
              {versions.length === 0 ? <p className="muted">No earlier versions yet.</p> : null}
              <ul className="version-list">
                {versions.map((version, index) => (
                  <li key={version.id || `${index}`}>
                    <span>
                      {version.title || `Version ${version.version ?? versions.length - index}`}
                      <span className="muted"> · {formatDate(version.createdAt)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      ) : null}
    </AppLayout>
  )
}
