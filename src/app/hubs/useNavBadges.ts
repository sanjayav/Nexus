import { useMemo } from 'react'
import { useAuth } from '../../lib/session'
import { hasPermission } from '../../lib/rbac'
import { useHome } from '../../lib/queries'
import { useAnomalyScan } from '../../features/analytics/anomalies/queries'
import type { NavBadgeKey, ResolvedDestination } from '../shell/navigation'

export type NavBadges = Partial<Record<NavBadgeKey, number>>

/**
 * Live counts for the navigation, from the persona-home payload the shell
 * already holds (GET /api/dashboard/home — scoped to the session by the
 * server, shared cache with My Day). Nothing is requested here that the
 * server would refuse, and nothing is written.
 *
 *   myTasks     open items assigned to me
 *   review      submissions waiting for my review
 *   approval    reviewed items waiting for my approval
 *   sections    report sections returned to me or waiting for my review
 *   signatures  frozen report versions I have not signed
 */
export function useNavBadges(): NavBadges {
  const { data } = useHome()
  return useMemo(() => {
    if (!data) return {}
    return {
      myTasks: data.mine?.counts.open,
      review: data.review?.count,
      approval: data.approval?.count,
      sections: data.chapters?.filter(
        (c) => c.status === 'returned' || (c.role === 'reviewer' && c.status === 'in_review'),
      ).length,
      signatures: data.signatures?.filter((s) => !s.signedByMe).length,
    }
  }, [data])
}

/**
 * Critical anomalies, for the tab that shows them. The scan is its own
 * request, so it runs only while that tab is on screen and only for sessions
 * holding analytics.view.
 */
export function useAnomalyBadge(wanted: boolean): number | undefined {
  const { permissions, user } = useAuth()
  const enabled = wanted && !!user && hasPermission(permissions, 'analytics.view')
  const scan = useAnomalyScan('role', { includeSuppressed: false, limit: 1, enabled })
  return enabled ? scan.data?.summary.critical : undefined
}

/** What waits in a destination: the sum of its links' counts (anomalies are a finding, not work waiting). */
export function destinationBadge(destination: ResolvedDestination, badges: NavBadges): number {
  let n = 0
  for (const tab of destination.tabs) {
    for (const l of tab.links.length ? tab.links : [tab]) {
      if (l.badge && l.badge !== 'anomalies') n += badges[l.badge] ?? 0
    }
  }
  return n
}
