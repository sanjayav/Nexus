import { createContext, useContext } from 'react'
import type { Subscription } from '../../../shared/subscription'
import type { AuthUser, SessionScope } from '../api/auth'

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
  /** Free-trial / full-platform state of the organisation. Never display `plan`. */
  subscription?: Subscription
  /** Signed in to the shared, read-only public demo (banner; writes answer 403 `demo_read_only`). */
  publicDemo?: boolean
}

export interface AuthContextValue {
  user: User | null
  isAuthenticated: boolean
  permissions: string[]
  login: (email: string, password: string) => Promise<boolean>
  /** Accept an invitation; signs the new account in. Throws ApiError (with `code`) on failure. */
  acceptInvite: (data: {
    token: string
    name: string
    password: string
    consent: true
    locale?: 'en' | 'zh'
  }) => Promise<User>
  /** Start a session from a token issued elsewhere (SSO hand-off, phone OTP, MFA verify, self-serve signup). */
  signInWithToken: (token: string, user?: AuthUser) => Promise<void>
  logout: () => void
  refreshUser: () => Promise<void>
}

// Map DB role slugs to legacy short codes (for Role field backwards compat).
const SLUG_TO_ROLE: Record<string, Role> = {
  admin: 'PA',
  platform_admin: 'PA',
  'team-lead': 'TL',
  subsidiary_lead: 'TL',
  group_sustainability_officer: 'SO',
  plant_manager: 'FM',
  analyst: 'FM',
  data_contributor: 'FM',
  viewer: 'SO',
  auditor: 'AUD',
}

export function toSessionUser(u: AuthUser): User {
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
    subscription: u.subscription,
    publicDemo: u.publicDemo === true,
  }
}

/** True for a session in the shared, read-only public demo. */
export function isPublicDemo(user: Pick<User, 'publicDemo'> | null | undefined): boolean {
  return user?.publicDemo === true
}

/**
 * Nexus staff with no tenant role: they get the platform console only and no
 * tenant data, so tenant-scoped queries must not run for them.
 */
export function isConsoleOnly(user: Pick<User, 'isPlatformOperator' | 'roles'> | null | undefined): boolean {
  return user?.isPlatformOperator === true && (user.roles ?? []).length === 0
}

/** Provided by <AuthProvider> (./AuthProvider.tsx). */
export const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider')
  return ctx
}
