import { createContext, useCallback, useContext } from 'react'
import { canAccessRoute } from '../../shared/access'
import { useAuth } from './session/AuthContext'
import { resolvePermissions } from './rbac'

/**
 * "No dead ends": a link renders only when its URL is a route the SPA serves
 * AND the session's permissions open it (shared/access ROUTE_PERMISSIONS).
 *
 * The route table is injected by the app (src/app/App.tsx mounts
 * <RouteTableProvider paths={…}> from ./RouteTableProvider), so features
 * never import from app/.
 */
export type RoutePatterns = readonly RegExp[]

/** Compile route paths ('/reports/:reportId') into exact-match patterns. */
export function compileRoutes(paths: readonly string[]): RoutePatterns {
  return paths.map((p) => {
    const rx = p
      .split('/')
      .map((seg) => (seg.startsWith(':') ? '[^/]+' : seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
      .join('/')
    return new RegExp(`^${rx}$`)
  })
}

/** Provided by <RouteTableProvider> (./RouteTableProvider.tsx). */
export const RouteTableContext = createContext<RoutePatterns>([])

const pathOf = (to: string) => to.split(/[?#]/)[0] || '/'

export function isServedRoute(patterns: RoutePatterns, to: string): boolean {
  const path = pathOf(to)
  return patterns.some((p) => p.test(path))
}

/** Served by the SPA and permitted for these permissions. */
export function canOpen(patterns: RoutePatterns, perms: readonly string[], to: string): boolean {
  return isServedRoute(patterns, to) && canAccessRoute([...perms], pathOf(to))
}

/** `can(path)` for the signed-in user. */
export function useCanOpen(): (to: string) => boolean {
  const patterns = useContext(RouteTableContext)
  const { user } = useAuth()
  const perms = resolvePermissions(user)
  return useCallback((to: string) => canOpen(patterns, perms, to), [patterns, perms])
}

/** First served + permitted URL among candidates (e.g. a new page, then its fallback). */
export function firstOpen(
  can: (to: string) => boolean,
  ...candidates: Array<string | null | undefined>
): string | null {
  for (const c of candidates) if (c && can(c)) return c
  return null
}
