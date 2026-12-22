import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'

type Props = {
  title: string
  search?: string
  onSearch?: (value: string) => void
  children: ReactNode
}

export function AppLayout({ title, search, onSearch, children }: Props) {
  const { user, logout, backendDown } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(search ?? '')

  useEffect(() => {
    setDraft(search ?? '')
  }, [search])

  function submitSearch(event: FormEvent) {
    event.preventDefault()
    onSearch?.(draft.trim())
  }

  async function onLogout() {
    await logout()
    navigate('/login')
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar${open ? ' open' : ''}`}>
        <div className="brand">
          <img className="brand-mark" src="/logo.svg" alt="" />
          LM Artifacts
        </div>
        <nav className="nav">
          <NavLink to="/" end onClick={() => setOpen(false)}>
            My Artifacts
          </NavLink>
          <NavLink to="/shared" onClick={() => setOpen(false)}>
            Shared with me
          </NavLink>
          <NavLink to="/settings" onClick={() => setOpen(false)}>
            Settings
          </NavLink>
        </nav>
        <div className="sidebar-footer">
          <div>{user?.name || user?.email}</div>
          <button type="button" className="btn" style={{ marginTop: 10 }} onClick={() => void onLogout()}>
            Sign out
          </button>
        </div>
      </aside>
      {open ? (
        <button
          type="button"
          className="dialog-backdrop mobile-only"
          aria-label="Close menu"
          onClick={() => setOpen(false)}
          style={{ background: 'rgba(20,24,33,0.28)' }}
        />
      ) : null}
      <div className="main">
        <header className="topbar">
          <button type="button" className="btn menu-btn" onClick={() => setOpen(true)}>
            Menu
          </button>
          <h1>{title}</h1>
          {onSearch ? (
            <form className="search" onSubmit={submitSearch}>
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Search artifacts"
                aria-label="Search artifacts"
              />
            </form>
          ) : null}
        </header>
        <div className="content">
          {backendDown ? (
            <div className="banner">The API is not reachable yet. You can keep browsing; actions will retry when it is up.</div>
          ) : null}
          {children}
        </div>
      </div>
    </div>
  )
}
