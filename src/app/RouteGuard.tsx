import type { ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { canAccessRoute } from '../../shared/access'
import { useAuth } from '../lib/session'
import Forbidden from './Forbidden'

/**
 * Client route guard: renders the page only when the session's permissions
 * open the current URL (shared/access canAccessRoute — longest prefix wins,
 * unmapped routes need only a session). Otherwise the 403 page.
 */
export default function RouteGuard({ children }: { children: ReactNode }) {
  const { permissions } = useAuth()
  const { pathname } = useLocation()
  return canAccessRoute(permissions, pathname) ? <>{children}</> : <Forbidden />
}
