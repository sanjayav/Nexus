/** In-app notifications of the signed-in user (消息中心). */
import { markNotificationReadBody } from '../../../shared/contracts/org.js'
import { orgAction, viewQuery, VIEW, type OrgContext } from '../kit.js'
import { localiseNotificationRow } from '../../notify/notify.js'

const me = (ctx: OrgContext) => (ctx.principal.email || '').toLowerCase()

export const views = {
  notifications: orgAction({
    permission: VIEW,
    schema: viewQuery('notifications', {}),
    run: async (ctx) => {
      const rows = (await ctx.sql`
        SELECT id, kind, subject, body, route, related_assignment_id, read_at, created_at, message_key, params, locale
        FROM notifications
        WHERE org_id = ${ctx.orgId} AND lower(recipient_email) = ${me(ctx)}
        ORDER BY created_at DESC
        LIMIT 50
      `) as Array<Record<string, unknown>>
      // Shown in the reader's language, whatever language each one was sent in.
      return rows.map((row) => {
        const {
          message_key: _key,
          params: _params,
          locale: _locale,
          ...shown
        } = localiseNotificationRow(row, ctx.locale)
        return shown
      })
    },
  }),
  'notification-count': orgAction({
    permission: VIEW,
    schema: viewQuery('notification-count', {}),
    run: async (ctx) => {
      const rows = (await ctx.sql`
        SELECT COUNT(*)::int AS n FROM notifications
        WHERE org_id = ${ctx.orgId} AND lower(recipient_email) = ${me(ctx)} AND read_at IS NULL
      `) as Array<{ n: number }>
      return { unread: rows[0]?.n ?? 0 }
    },
  }),
}

export const actions = {
  'mark-notification-read': orgAction({
    permission: 'member',
    schema: markNotificationReadBody,
    run: async (ctx, b) => {
      if (b.id === 'all') {
        await ctx.sql`UPDATE notifications SET read_at = now() WHERE org_id = ${ctx.orgId} AND lower(recipient_email) = ${me(ctx)} AND read_at IS NULL`
      } else {
        await ctx.sql`UPDATE notifications SET read_at = now() WHERE id = ${b.id} AND org_id = ${ctx.orgId} AND lower(recipient_email) = ${me(ctx)}`
      }
      return { ok: true }
    },
  }),
}
