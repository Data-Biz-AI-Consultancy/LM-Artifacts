import { Navigate, Route, Routes } from 'react-router-dom'
import { RequireAuth } from './components/RequireAuth'
import { ArtifactPage } from './pages/ArtifactPage'
import { DrivePage } from './pages/DrivePage'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { PublicViewerPage } from './pages/PublicViewerPage'
import { SettingsPage } from './pages/SettingsPage'
import { SignupPage } from './pages/SignupPage'

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/s/:shareToken" element={<PublicViewerPage />} />
      <Route
        path="/"
        element={
          <RequireAuth>
            <DrivePage scope="mine" />
          </RequireAuth>
        }
      />
      <Route
        path="/shared"
        element={
          <RequireAuth>
            <DrivePage scope="shared" />
          </RequireAuth>
        }
      />
      <Route
        path="/a/:id"
        element={
          <RequireAuth>
            <ArtifactPage />
          </RequireAuth>
        }
      />
      <Route
        path="/settings"
        element={
          <RequireAuth>
            <SettingsPage />
          </RequireAuth>
        }
      />
      <Route path="/home" element={<Navigate to="/" replace />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
