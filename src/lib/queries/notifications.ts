/**
 * Notifications shared by the shell (bell badge) and /inbox: one unread count,
 * one cache domain. Any read/unread change invalidates
 * `queryKeys.notifications.all`, so the badge and the inbox never disagree.
 */
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { notificationsApi } from '../api/notifications'
import { queryKeys } from './keys'

/** Unread notifications of the caller; polled every 30 s while the app is open. */
export function useUnreadCount() {
  return useQuery({
    queryKey: queryKeys.notifications.unread(),
    queryFn: () => notificationsApi.unreadNotificationCount(),
    refetchInterval: 30_000,
    staleTime: 15_000,
  })
}

/** Adjust the cached unread count at once (e.g. -1 after marking one read). */
export function bumpUnreadCount(qc: QueryClient, delta: number | 'clear'): void {
  qc.setQueryData<number>(queryKeys.notifications.unread(), (n) =>
    delta === 'clear' ? 0 : Math.max(0, (n ?? 0) + delta),
  )
}

/** Refetch the badge and every inbox list after a read/unread change. */
export function useInvalidateNotifications() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: queryKeys.notifications.all })
}
