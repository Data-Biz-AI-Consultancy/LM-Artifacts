import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { fetchPublicShare, fetchPublicShareMarkdown, publicPreviewSrc } from '../api/client'
import type { Artifact } from '../api/types'
import { errorMessage } from '../lib/format'

const IFRAME_SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups'

export function PublicViewerPage() {
  const { shareToken = '' } = useParams()
  const [artifact, setArtifact] = useState<Artifact | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const next = await fetchPublicShare(shareToken)
        if (!cancelled) setArtifact(next)
      } catch (err) {
        if (!cancelled) setError(errorMessage(err, 'Could not load this shared artifact.'))
      } finally {
        if (!cancelled) setReady(true)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [shareToken])

  const src = publicPreviewSrc(shareToken, artifact)

  async function downloadMarkdown() {
    setBusy(true)
    setError(null)
    try {
      const markdown = await fetchPublicShareMarkdown(shareToken)
      const blob = new Blob([markdown], { type: 'text/markdown' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${artifact?.title || 'artifact'}.md`
      link.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(errorMessage(err, 'Could not download Markdown.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="public-shell">
      <header className="public-bar">
        <div className="inline">
          <img className="brand-mark" src="/logo-on-dark.svg" alt="" />
          <h1>{artifact?.title || 'Shared artifact'}</h1>
        </div>
        <div className="inline">
          <span>{artifact?.ownerEmail || ''}</span>
          {artifact ? (
            <button type="button" className="btn" onClick={() => void downloadMarkdown()} disabled={busy}>
              Download Markdown
            </button>
          ) : null}
        </div>
      </header>
      {error ? (
        <div className="banner error" style={{ margin: 12 }}>
          {error}
        </div>
      ) : null}
      {!ready ? (
        <p className="muted" style={{ padding: 16, color: '#d5dbe8' }}>
          Loading…
        </p>
      ) : (
        <iframe className="public-frame" title={artifact?.title || 'Shared artifact'} src={src} sandbox={IFRAME_SANDBOX} />
      )}
    </div>
  )
}
