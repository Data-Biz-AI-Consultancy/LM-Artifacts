import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>Page not found</h1>
        <p>That route is not part of this Drive.</p>
        <Link to="/">Go to My Artifacts</Link>
      </div>
    </div>
  )
}
