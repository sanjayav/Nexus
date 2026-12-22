import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { auth as authApi, type AuthUser } from '../api/auth'
import { meQuery } from '../queries/session'
import { resolvePermissions } from '../rbac'
import { setUserContext } from '../sentry'
import { AuthContext, toSessionUser, type AuthContextValue, type User } from './AuthContext'
import {
  endSession,
  hasToken,
  onSessionEnd,
  readStoredUser,
  setToken,
  writeStoredUser,
  type SessionEndReason,
} from './session'

/** Where sign-in explains why the session ended (Login reads these parameters). */
const SIGN_IN_AFTER: Record<SessionEndReason, string | null> = {
  signed_out: null,
  signed_out_everywhere: '/login?signedOut=all',
  expired: '/login?expired=1',
}

/**
 * The signed-in user for the whole app. Renders instantly from the cached
 * snapshot (src/lib/session/session.ts), then stays in step with /api/auth/me.
 * Must sit inside the QueryClientProvider: sign-out and expiry clear the cache.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [user, setUser] = useState<User | null>(() => storedUser())

  useEffect(() => {
    if (user) writeStoredUser(user)
  }, [user])

  // Sign-out (this tab), sign-out everywhere and expiry (a request answered
  // 401 after a failed refresh). The last two open sign-in with an
  // explanation as a full page load: a client-side navigation would race the
  // signed-out redirect to plain /login and lose the message.
  useEffect(
    () =>
      onSessionEnd((reason) => {
        setUser(null)
        setUserContext(null)
        queryClient.clear()
        const explained = SIGN_IN_AFTER[reason]
        if (explained && window.location.pathname !== '/login') window.location.assign(explained)
      }),
    [queryClient],
  )

  const adopt = useCallback((u: User) => {
    setUser(u)
    // No-op when VITE_SENTRY_DSN is unset.
    setUserContext({ id: u.id, email: u.email })
  }, [])

  const refreshUser = useCallback(async () => {
    if (!hasToken()) return
    try {
      const me = await queryClient.fetchQuery({ ...meQuery, staleTime: 0 })
      adopt(toSessionUser(me))
    } catch {
      // An expired token is handled by the HTTP client (refresh, else /login).
    }
  }, [queryClient, adopt])

  const startSession = useCallback(
    (token: string, u: AuthUser): User => {
      queryClient.clear()
      setToken(token)
      queryClient.setQueryData(meQuery.queryKey, u)
      const next = toSessionUser(u)
      adopt(next)
      return next
    },
    [queryClient, adopt],
  )

  /** Password sign-in. Any failure (including an MFA challenge this form cannot answer) returns false. */
  const login = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      try {
        const res = await authApi.login(email.trim().toLowerCase(), password)
        if ('mfaRequired' in res && res.mfaRequired) return false
        startSession(res.token, res.user)
        return true
      } catch {
        return false
      }
    },
    [startSession],
  )

  const acceptInvite = useCallback(
    async (data: {
      token: string
      name: string
      password: string
      consent: true
      locale?: 'en' | 'zh'
    }): Promise<User> => {
      const res = await authApi.acceptInvite(data)
      return startSession(res.token, res.user)
    },
    [startSession],
  )

  const signInWithToken = useCallback(
    async (token: string, u?: AuthUser) => {
      if (u) {
        startSession(token, u)
        return
      }
      queryClient.clear()
      setToken(token)
      await refreshUser()
    },
    [queryClient, refreshUser, startSession],
  )

  const logout = useCallback(() => endSession('signed_out'), [])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      permissions: resolvePermissions(user),
      login,
      acceptInvite,
      signInWithToken,
      logout,
      refreshUser,
    }),
    [user, login, acceptInvite, signInWithToken, logout, refreshUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

/** The cached snapshot, if it still looks like a session user. */
function storedUser(): User | null {
  const u = readStoredUser()
  if (!u || typeof u !== 'object') return null
  const { email, name, tenantId } = u as Partial<User>
  return typeof email === 'string' && typeof name === 'string' && typeof tenantId === 'string' ? (u as User) : null
}
