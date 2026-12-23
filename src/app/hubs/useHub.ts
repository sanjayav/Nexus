import { useEffect, useMemo, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../lib/session'
import { resolveHub, type DestinationKey, type HubMatch } from '../shell/navigation'
import type { HubLinkState } from '../shell/shellContext'

const isHubState = (s: unknown): s is HubLinkState =>
  typeof s === 'object' && s !== null && typeof (s as { hub?: unknown }).hub === 'string'

/**
 * The hub the current URL belongs to for this session. A page that sits in
 * two hubs (anomalies, roll-up, targets) stays in the hub it was reached
 * from: the link's router state names it, and otherwise the hub the user was
 * already in wins.
 */
export function useHub(): HubMatch | null {
  const { permissions } = useAuth()
  const location = useLocation()
  const pathname = location.pathname
  const state: unknown = location.state
  const last = useRef<DestinationKey | null>(null)
  const asked = isHubState(state) ? state.hub : null
  const match = useMemo(
    () => resolveHub(pathname, permissions, asked ?? last.current),
    // `permissions` is a fresh array per render; its content is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pathname, asked, permissions.join(' ')],
  )
  const key = match?.destination.key ?? null
  useEffect(() => {
    if (key) last.current = key
  }, [key])
  return match
}
