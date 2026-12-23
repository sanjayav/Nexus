import { z } from 'zod'
import { route } from '../server/http/route.js'
import { q, uuid } from '../server/http/validate.js'
import { localiseNotificationRow } from '../server/notify/notify.js'
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notificationCounts,
  type Recipient,
} from '../server/notify/repo.js'

/**
 * /api/notifications — the caller's own notifications.
 *
 *   GET  ?limit=20&offset=0&kind=approval → { notifications, unread, total, limit, offset }
 *   POST { action: 'mark-read', id: <uuid|'all'> } | { action: 'mark-all-read' } → { ok: true }
 *
 * A user sees rows addressed to their user id, or (legacy rows) to their
 * email; users without an email (WeCom / DingTalk) match by id only.
 */
const DEFAULT_LIMIT = 20
const MAX_LIMIT = 100

const listQuery = z.object({
  limit: q.int(-1_000_000, 1_000_000).optional(),
  offset: q.int(-1_000_000, Number.MAX_SAFE_INTEGER).optional(),
  kind: q.string(80).optional(),
})
const postBody = z.discriminatedUnion('action', [
  z.object({ action: z.literal('mark-all-read') }),
  z.object({ action: z.literal('mark-read'), id: z.union([uuid, z.literal('all')]) }),
])

/** The caller as a recipient (lower-cased email; '' when the account has none). */
function recipient(ctx: { principal: { sub: string; email?: string | null } }): Recipient {
  return { userId: ctx.principal.sub, email: (ctx.principal.email ?? '').toLowerCase().trim() }
}

export default route({ auth: 'session' })
  .get({
    query: listQuery,
    handler: async (ctx) => {
      const who = recipient(ctx)
      const limit = Math.min(Math.max(ctx.query.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT)
      const offset = Math.max(ctx.query.offset ?? 0, 0)
      const kind = ctx.query.kind ?? null
      const rows = await listNotifications(ctx.sql, ctx.orgId, who, { limit, offset, kind })
      const counts = await notificationCounts(ctx.sql, ctx.orgId, who)
      const notifications = rows.map((row) => localiseNotificationRow(row, ctx.locale))
      return { notifications, unread: counts.unread, total: counts.total, limit, offset }
    },
  })
  .post({
    body: postBody,
    handler: async (ctx) => {
      const who = recipient(ctx)
      const b = ctx.body
      if (b.action === 'mark-all-read' || b.id === 'all') {
        await markAllNotificationsRead(ctx.sql, ctx.orgId, who)
      } else {
        await markNotificationRead(ctx.sql, b.id, who)
      }
      return { ok: true }
    },
  })
