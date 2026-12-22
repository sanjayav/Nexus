/**
 * Inbox — query keys and hooks over the notifications API. The server only
 * returns rows addressed to the caller (recipient_email = me), 20 a page.
 */
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query'
import { notificationsApi, type Notification } from '../../lib/api/notifications'
import { bumpUnreadCount, queryKeys } from '../../lib/queries'

export const INBOX_PAGE = 20

type InboxPage = Awaited<ReturnType<typeof notificationsApi.inboxNotifications>>
type InboxData = InfiniteData<InboxPage, number>

/** Under the shared notifications domain, so the shell's unread badge refreshes with the inbox. */
export const inboxKeys = {
  all: queryKeys.notifications.inbox(),
  list: (kind: string) => queryKeys.notifications.inboxList(kind),
}

/** Pages of the caller's inbox, newest first; `kind` 'all' means no filter (server-side). */
export function useInbox(kind: string) {
  return useInfiniteQuery({
    queryKey: inboxKeys.list(kind),
    initialPageParam: 0,
    // Switching the type filter keeps the current list on screen until the new one lands.
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) =>
      notificationsApi.inboxNotifications({
        limit: INBOX_PAGE,
        offset: pageParam,
        kind: kind === 'all' ? undefined : kind,
      }),
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.notifications.length, 0)
      return last.notifications.length > 0 && loaded < last.total ? loaded : undefined
    },
  })
}

/** Flattened view of the pages: rows, the latest counts. */
export function inboxView(data: InboxData | undefined): { rows: Notification[]; total: number; unread: number } {
  const pages = data?.pages ?? []
  const last = pages.at(-1)
  return { rows: pages.flatMap((p) => p.notifications), total: last?.total ?? 0, unread: last?.unread ?? 0 }
}

/** Apply a change to every cached inbox list; returns a rollback. */
function patchInbox(
  qc: QueryClient,
  edit: (n: Notification) => Notification,
  unreadDelta: (page: InboxPage) => number,
) {
  const snapshot = qc.getQueriesData<InboxData>({ queryKey: inboxKeys.all })
  qc.setQueriesData<InboxData>({ queryKey: inboxKeys.all }, (data) =>
    data
      ? {
          ...data,
          pages: data.pages.map((p) => ({
            ...p,
            unread: Math.max(0, p.unread + unreadDelta(p)),
            notifications: p.notifications.map(edit),
          })),
        }
      : data,
  )
  return () => {
    for (const [key, value] of snapshot) qc.setQueryData(key, value)
  }
}

/** Mark one notification read — the dot fades at once and comes back if the server refuses. */
export function useMarkRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (n: Notification) => notificationsApi.markNotificationRead(n.id),
    onMutate: async (n: Notification) => {
      await qc.cancelQueries({ queryKey: inboxKeys.all })
      const now = new Date().toISOString()
      if (!n.read_at) bumpUnreadCount(qc, -1)
      return {
        rollback: patchInbox(
          qc,
          (x) => (x.id === n.id && !x.read_at ? { ...x, read_at: now } : x),
          () => -1,
        ),
      }
    },
    onError: (_e, _n, ctx) => ctx?.rollback(),
    // The bell's badge reads the server's count again either way.
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.notifications.unread() }),
  })
}

export function useMarkAllRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => notificationsApi.markAllNotificationsRead(),
    onSuccess: () => {
      const now = new Date().toISOString()
      patchInbox(
        qc,
        (x) => (x.read_at ? x : { ...x, read_at: now }),
        (p) => -p.unread,
      )
      bumpUnreadCount(qc, 'clear')
      return qc.invalidateQueries({ queryKey: queryKeys.notifications.all })
    },
  })
}
