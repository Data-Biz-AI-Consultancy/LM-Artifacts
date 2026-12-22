import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { fetchPublicShare, publicPreviewSrc } from '../api/client'
import type { Artifact } from '../api/types'
import { errorMessage } from '../lib/format'

const IFRAME_SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups'

export function PublicViewerPage() {
  const { shareToken = '' } = useParams()
  const [artifact, setArtifact] = useState<Artifact | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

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

  return (
    <div className="public-shell">
      <header className="public-bar">
        <h1>{artifact?.title || 'Shared artifact'}</h1>
        <span>{artifact?.ownerEmail || ''}</span>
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
