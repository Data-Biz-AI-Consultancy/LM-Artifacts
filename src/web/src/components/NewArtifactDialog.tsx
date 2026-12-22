import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { artifactsApi } from '../api/client'
import { errorMessage } from '../lib/format'
import { Modal } from './Modal'

type Props = {
  folderId?: string | null
  onClose: () => void
  onCreated?: () => void
}

export function NewArtifactDialog({ folderId, onClose, onCreated }: Props) {
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [html, setHtml] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const created = await artifactsApi.create({
        title: title.trim(),
        html,
        folderId: folderId ?? undefined,
      })
      onCreated?.()
      onClose()
      if (created?.id) navigate(`/a/${created.id}`)
    } catch (err) {
      setError(errorMessage(err, 'Could not create the artifact.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="New artifact" onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        {error ? <div className="banner error">{error}</div> : null}
        <div className="field">
          <label htmlFor="artifact-title">Title</label>
          <input
            id="artifact-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            autoFocus
            required
          />
        </div>
        <div className="field">
          <label htmlFor="artifact-html">HTML</label>
          <textarea
            id="artifact-html"
            rows={12}
            value={html}
            onChange={(event) => setHtml(event.target.value)}
            placeholder="Paste HTML"
            required
          />
        </div>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={busy || !title.trim() || !html.trim()}>
            Create
          </button>
        </div>
      </form>
    </Modal>
  )
}
