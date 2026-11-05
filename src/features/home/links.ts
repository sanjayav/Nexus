import { useCallback } from 'react'
import { useAuth } from '../auth/AuthContext'
import { canAccessRoute, resolvePermissions } from '../../lib/rbac'
import { APP_ROUTES, PUBLIC_ROUTES } from '../../app/routes'

/**
 * "No dead ends": a home link renders only when its URL is a route the SPA
 * serves AND the session's permissions open it (shared/access
 * ROUTE_PERMISSIONS). Anything else is plain text.
 */
const PATTERNS = [...APP_ROUTES, ...PUBLIC_ROUTES].map(r => {
  const rx = r.path.split('/').map(seg => (seg.startsWith(':') ? '[^/]+' : seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/')
  return new RegExp(`^${rx}$`)
})

export function isServedRoute(to: string): boolean {
  const path = to.split(/[?#]/)[0] || '/'
  return PATTERNS.some(p => p.test(path))
}

export function canOpen(perms: readonly string[], to: string): boolean {
  const path = to.split(/[?#]/)[0] || '/'
  return isServedRoute(path) && canAccessRoute([...perms], path)
}

/** `can(path)` for the signed-in user. */
export function useCanOpen(): (to: string) => boolean {
  const { user } = useAuth()
  const perms = resolvePermissions(user)
  return useCallback((to: string) => canOpen(perms, to), [perms])
}

/** First served + permitted URL among candidates (e.g. a new page, then its fallback). */
export function firstOpen(can: (to: string) => boolean, ...candidates: Array<string | null | undefined>): string | null {
  for (const c of candidates) if (c && can(c)) return c
  return null
}
