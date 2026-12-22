import { useState, type FormEvent } from 'react'
import { foldersApi } from '../api/client'
import { errorMessage } from '../lib/format'
import { Modal } from './Modal'

type Props = {
  parentId?: string | null
  onClose: () => void
  onCreated: () => void
}

export function NewFolderDialog({ parentId, onClose, onCreated }: Props) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await foldersApi.create({ name: name.trim(), parentId: parentId ?? null })
      onCreated()
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'Could not create the folder.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="New folder" onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        {error ? <div className="banner error">{error}</div> : null}
        <div className="field">
          <label htmlFor="folder-name">Name</label>
          <input
            id="folder-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
            required
          />
        </div>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={busy || !name.trim()}>
            Create
          </button>
        </div>
      </form>
    </Modal>
  )
}
