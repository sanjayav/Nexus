import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react'
import { auth as authApi, setToken, clearToken, type AuthUser, type SessionScope } from '../../lib/api'
import { resolvePermissions } from '../../lib/rbac'
import { setUserContext } from '../../lib/sentry'

export type Role = 'PA' | 'TL' | 'FM' | 'SO' | 'AUD' | 'AUTO'

export interface User {
  id?: string
  email: string
  name: string
  role: Role
  tenantId: string
  groups?: string[]
  subdivisions?: string[]
  sources?: string[]
  roles?: string[]
  roleNames?: string[]
  permissions?: string[]
  preferredFrameworkId?: string
  /** From the session payload; drive the persona home and the landing route. */
  primaryRole?: string | null
  homeRoute?: string
  isPlatformOperator?: boolean
  locale?: string | null
  /** Entity scope from the session payload (whole tenant, or these units and below). */
  scope?: SessionScope
}

type AuthContextValue = {
  user: User | null
  isAuthenticated: boolean
  permissions: string[]
  login: (email: string, password: string) => Promise<boolean>
  /** Accept an invitation; signs the new account in. Throws ApiError (code in body) on failure. */
  acceptInvite: (data: { token: string; name: string; password: string; consent: true; locale?: 'en' | 'zh' }) => Promise<User>
  logout: () => void
  refreshUser: () => Promise<void>
}

// Map DB role slugs to legacy short codes (for Role field backwards compat).
const SLUG_TO_ROLE: Record<string, Role> = {
  'admin': 'PA',
  'platform_admin': 'PA',
  'team-lead': 'TL',
  'subsidiary_lead': 'TL',
  'group_sustainability_officer': 'SO',
  'plant_manager': 'FM',
  'analyst': 'FM',
  'data_contributor': 'FM',
  'viewer': 'SO',
  'auditor': 'AUD',
}

function dbUserToUser(u: AuthUser): User {
  const primarySlug = u.roles?.[0] || 'viewer'
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: SLUG_TO_ROLE[primarySlug] || 'SO',
    tenantId: u.orgId,
    roles: u.roles,
    roleNames: u.roleNames,
    permissions: u.permissions,
    preferredFrameworkId: u.preferredFrameworkId,
    primaryRole: u.primaryRole ?? null,
    homeRoute: u.homeRoute,
    isPlatformOperator: u.isPlatformOperator === true,
    locale: u.locale ?? null,
    scope: u.scope,
  }
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    const stored = localStorage.getItem('aeiforo_auth_user')
    const token = localStorage.getItem('aeiforo_token')
    if (!stored) return null
    if (!token) {
      localStorage.removeItem('aeiforo_auth_user')
      return null
    }
    try { return JSON.parse(stored) } catch { return null }
  })

  useEffect(() => {
    if (user) {
      localStorage.setItem('aeiforo_auth_user', JSON.stringify(user))
    }
  }, [user])

  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem('aeiforo_token')
    if (!token) return
    try {
      const me = await authApi.me()
      const u = dbUserToUser(me)
      setUser(u)
      // No-op when VITE_SENTRY_DSN is unset.
      setUserContext({ id: u.id, email: u.email })
    } catch {
      // Token expired — let the next API call trigger the global 401 → /login redirect
    }
  }, [])

  /**
   * Live auth only. Hits /api/auth/login against Neon. Any failure (including
   * network) returns false — we never fall back to demo credentials.
   */
  const login = async (email: string, password: string): Promise<boolean> => {
    const resolvedEmail = email.trim().toLowerCase()
    try {
      const res = await authApi.login(resolvedEmail, password)
      // MFA-required flow returns `{ mfaRequired: true, tempToken }`. Current
      // UI doesn't have the verify step wired in, so we treat it as a failed
      // login. When MFA verify is built, swap this branch to set MFA state.
      if ('mfaRequired' in res && res.mfaRequired) {
        return false
      }
      setToken(res.token)
      const u = dbUserToUser(res.user)
      setUser(u)
      setUserContext({ id: u.id, email: u.email })
      return true
    } catch {
      return false
    }
  }

  const acceptInvite = async (data: { token: string; name: string; password: string; consent: true; locale?: 'en' | 'zh' }): Promise<User> => {
    const res = await authApi.acceptInvite(data)
    setToken(res.token)
    const u = dbUserToUser(res.user)
    setUser(u)
    setUserContext({ id: u.id, email: u.email })
    return u
  }

  const logout = () => {
    setUser(null)
    clearToken()
    localStorage.removeItem('aeiforo_auth_user')
    setUserContext(null)
  }

  const permissions = user
    ? ((user.permissions && user.permissions.length > 0) ? user.permissions : resolvePermissions(user))
    : []

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: Boolean(user), permissions, login, acceptInvite, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider')
  return ctx
}
