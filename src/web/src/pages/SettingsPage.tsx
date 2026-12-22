import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { tokensApi } from '../api/client'
import type { ApiTokenRecord } from '../api/types'
import { AppLayout } from '../components/AppLayout'
import { useAuth } from '../auth/AuthContext'
import { errorMessage, formatDate, formatRetention } from '../lib/format'

export function SettingsPage() {
  const { user, settings } = useAuth()
  const [tokens, setTokens] = useState<ApiTokenRecord[]>([])
  const [error, setError] = useState<string | null>(null)
  const [createdToken, setCreatedToken] = useState<string | null>(null)
  const [tokenName, setTokenName] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setError(null)
    try {
      setTokens(await tokensApi.list())
    } catch (err) {
      setTokens([])
      setError(errorMessage(err, 'Could not load API tokens.'))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function createToken(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setCreatedToken(null)
    try {
      const result = await tokensApi.create({ name: tokenName.trim() })
      setCreatedToken(result.token)
      setTokenName('')
      await load()
    } catch (err) {
      setError(errorMessage(err, 'Could not create a token.'))
    } finally {
      setBusy(false)
    }
  }

  async function removeToken(id: string) {
    if (!window.confirm('Revoke this token?')) return
    setBusy(true)
    try {
      await tokensApi.remove(id)
      await load()
    } catch (err) {
      setError(errorMessage(err, 'Could not revoke the token.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppLayout title="Settings">
      {error ? <div className="banner error">{error}</div> : null}

      <section className="panel">
        <h2>Account</h2>
        <p>
          {user?.name || 'Signed in'}
          <span className="muted"> · {user?.email}</span>
        </p>
        <p className="muted">
          Default retention: {formatRetention(settings?.defaultRetentionDays ?? null)}
        </p>
      </section>

      <section className="panel">
        <h2>API tokens</h2>
        <p className="muted">Use tokens with agents and the CLI. The secret is shown once.</p>
        {createdToken ? (
          <div className="stack" style={{ margin: '12px 0' }}>
            <div className="banner">Copy this token now. You will not see it again.</div>
            <div className="token-once">{createdToken}</div>
          </div>
        ) : null}
        <form className="inline" onSubmit={createToken} style={{ margin: '12px 0' }}>
          <input
            value={tokenName}
            onChange={(event) => setTokenName(event.target.value)}
            placeholder="Token name"
            aria-label="Token name"
          />
          <button className="btn primary" type="submit" disabled={busy || !tokenName.trim()}>
            Create token
          </button>
        </form>
        {tokens.length === 0 ? <p className="muted">No tokens yet.</p> : null}
        <ul className="token-list">
          {tokens.map((token) => (
            <li key={token.id}>
              <span>
                {token.name || token.prefix || token.id}
                <span className="muted"> · {formatDate(token.createdAt)}</span>
              </span>
              <button type="button" className="icon-btn" onClick={() => void removeToken(token.id)} disabled={busy}>
                Revoke
              </button>
            </li>
          ))}
        </ul>
      </section>
    </AppLayout>
  )
}
