import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { artifactsApi, foldersApi } from '../api/client'
import type { Artifact, Folder } from '../api/types'
import { AppLayout } from '../components/AppLayout'
import { NewArtifactDialog } from '../components/NewArtifactDialog'
import { NewFolderDialog } from '../components/NewFolderDialog'
import { errorMessage, formatDate, formatDaysRemaining } from '../lib/format'

type Crumb = { id: string | null; name: string }

type Props = {
  scope: 'mine' | 'shared'
}

export function DrivePage({ scope }: Props) {
  const [params, setParams] = useSearchParams()
  const folderId = scope === 'mine' ? params.get('folder') : null
  const q = params.get('q') ?? ''
  const [folders, setFolders] = useState<Folder[]>([])
  const [artifacts, setArtifacts] = useState<Artifact[]>([])
  const [crumbs, setCrumbs] = useState<Crumb[]>([{ id: null, name: scope === 'mine' ? 'My Artifacts' : 'Shared with me' }])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [newFolder, setNewFolder] = useState(false)
  const [newArtifact, setNewArtifact] = useState(false)

  const title = scope === 'mine' ? 'My Artifacts' : 'Shared with me'

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [nextFolders, nextArtifacts] = await Promise.all([
        scope === 'mine' && !q ? foldersApi.list(folderId) : Promise.resolve([] as Folder[]),
        artifactsApi.list({
          folderId: scope === 'mine' && !q ? (folderId ?? '') : undefined,
          q: q || undefined,
          scope,
        }),
      ])
      setFolders(nextFolders)
      setArtifacts(nextArtifacts)
    } catch (err) {
      setFolders([])
      setArtifacts([])
      setError(errorMessage(err, 'Could not load artifacts.'))
    } finally {
      setLoading(false)
    }
  }, [folderId, q, scope])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    setCrumbs((current) => {
      const root = { id: null, name: title }
      if (!folderId) return [root]
      const existing = current.findIndex((crumb) => crumb.id === folderId)
      if (existing >= 0) return current.slice(0, existing + 1)
      const folder = folders.find((item) => item.id === folderId)
      return [...current.filter((crumb) => crumb.id !== folderId), { id: folderId, name: folder?.name ?? 'Folder' }]
    })
  }, [folderId, folders, title])

  const empty = !loading && folders.length === 0 && artifacts.length === 0

  const emptyCopy = useMemo(() => {
    if (q) return 'No artifacts match that search.'
    if (scope === 'shared') return 'Nothing has been shared with you yet.'
    return 'This folder is empty. Create a folder or paste HTML to add an artifact.'
  }, [q, scope])

  function openFolder(folder: Folder) {
    setCrumbs((current) => [...current.filter((crumb) => crumb.id !== folder.id), { id: folder.id, name: folder.name }])
    const next = new URLSearchParams(params)
    next.set('folder', folder.id)
    next.delete('q')
    setParams(next)
  }

  function goCrumb(crumb: Crumb) {
    const next = new URLSearchParams()
    if (crumb.id) next.set('folder', crumb.id)
    setParams(next)
  }

  function onSearch(value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set('q', value)
    else next.delete('q')
    setParams(next)
  }

  async function renameFolder(folder: Folder) {
    const name = window.prompt('Folder name', folder.name)?.trim()
    if (!name || name === folder.name) return
    try {
      await foldersApi.update(folder.id, { name })
      await load()
    } catch (err) {
      setError(errorMessage(err, 'Could not rename the folder.'))
    }
  }

  async function deleteFolder(folder: Folder) {
    if (!window.confirm(`Delete folder “${folder.name}”?`)) return
    try {
      await foldersApi.remove(folder.id)
      await load()
    } catch (err) {
      setError(errorMessage(err, 'Could not delete the folder.'))
    }
  }

  return (
    <AppLayout title={title} search={q} onSearch={onSearch}>
      {scope === 'mine' ? (
        <div className="crumb">
          {crumbs.map((crumb, index) => (
            <span key={`${crumb.id ?? 'root'}-${index}`}>
              {index > 0 ? ' / ' : null}
              {index === crumbs.length - 1 ? (
                crumb.name
              ) : (
                <button type="button" onClick={() => goCrumb(crumb)}>
                  {crumb.name}
                </button>
              )}
            </span>
          ))}
        </div>
      ) : null}

      <div className="toolbar">
        {scope === 'mine' ? (
          <>
            <button type="button" className="btn primary" onClick={() => setNewArtifact(true)}>
              New artifact
            </button>
            <button type="button" className="btn" onClick={() => setNewFolder(true)}>
              New folder
            </button>
          </>
        ) : null}
        <button type="button" className="btn" onClick={() => void load()}>
          Refresh
        </button>
      </div>

      {error ? <div className="banner error">{error}</div> : null}
      {loading ? <p className="muted">Loading…</p> : null}

      {!loading && folders.length > 0 ? (
        <div className="grid-folders">
          {folders.map((folder) => (
            <div className="folder-card" key={folder.id}>
              <button type="button" className="linkish" onClick={() => openFolder(folder)}>
                {folder.name}
              </button>
              <span className="inline">
                <button type="button" className="icon-btn" onClick={() => void renameFolder(folder)}>
                  Rename
                </button>
                <button type="button" className="icon-btn" onClick={() => void deleteFolder(folder)}>
                  Delete
                </button>
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {!loading && artifacts.length > 0 ? (
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Owner</th>
              <th>Updated</th>
              <th>Retention</th>
            </tr>
          </thead>
          <tbody>
            {artifacts.map((artifact) => (
              <tr key={artifact.id}>
                <td>
                  <Link className="row-link" to={`/a/${artifact.id}`}>
                    {artifact.title || 'Untitled artifact'}
                  </Link>
                </td>
                <td>{artifact.ownerEmail || '—'}</td>
                <td>{formatDate(artifact.updatedAt || artifact.lastActivityAt)}</td>
                <td>{formatDaysRemaining(artifact.daysRemaining, artifact.retentionDays)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {empty ? <div className="empty">{emptyCopy}</div> : null}

      {newFolder ? (
        <NewFolderDialog
          parentId={folderId}
          onClose={() => setNewFolder(false)}
          onCreated={() => void load()}
        />
      ) : null}
      {newArtifact ? (
        <NewArtifactDialog
          folderId={folderId}
          onClose={() => setNewArtifact(false)}
          onCreated={() => void load()}
        />
      ) : null}
    </AppLayout>
  )
}
