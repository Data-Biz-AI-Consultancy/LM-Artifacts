import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { authApi, isApiError, isBackendUnavailable } from '../api/client'
import type { MeSettings, User } from '../api/types'
import { errorMessage } from '../lib/format'

type AuthState = {
  user: User | null
  settings: MeSettings | null
  loading: boolean
  backendDown: boolean
  error: string | null
  refresh: () => Promise<void>
  login: (email: string, password: string) => Promise<void>
  signup: (email: string, password: string, name: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

const defaultSettings: MeSettings = {
  defaultRetentionDays: 30,
  allowSignup: true,
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [settings, setSettings] = useState<MeSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [backendDown, setBackendDown] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const me = await authApi.me()
      setUser(me.user)
      setSettings(me.settings ?? defaultSettings)
      setBackendDown(false)
      setError(null)
    } catch (err) {
      setUser(null)
      setSettings(null)
      if (isBackendUnavailable(err)) {
        setBackendDown(true)
        setError(errorMessage(err))
      } else if (isApiError(err) && err.status === 401) {
        setBackendDown(false)
        setError(null)
      } else {
        setBackendDown(false)
        setError(errorMessage(err))
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const login = useCallback(async (email: string, password: string) => {
    await authApi.login({ email, password })
    await refresh()
  }, [refresh])

  const signup = useCallback(async (email: string, password: string, name: string) => {
    await authApi.signup({ email, password, name })
    await refresh()
  }, [refresh])

  const logout = useCallback(async () => {
    try {
      await authApi.logout()
    } catch {
      /* still clear local session */
    }
    setUser(null)
    setSettings(null)
  }, [])

  const value = useMemo(
    () => ({ user, settings, loading, backendDown, error, refresh, login, signup, logout }),
    [user, settings, loading, backendDown, error, refresh, login, signup, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
