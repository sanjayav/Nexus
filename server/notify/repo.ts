/**
 * In-app notification queries (region database) for the signed-in caller.
 * A caller owns rows addressed to their user id, or (legacy rows) to their
 * email; an empty email never matches, so users without one (WeCom /
 * DingTalk) match by id only. Typed rows only; no request objects.
 */
import type { Sql } from '../platform/db.js'

/** Who the notifications are for: user id and lower-cased email ('' when none). */
export interface Recipient {
  userId: string
  email: string
}

/** WHERE fragment: rows addressed to this recipient. */
function addressedTo(sql: Sql, r: Recipient) {
  return sql`(recipient_user_id::text = ${r.userId} OR (${r.email} <> '' AND lower(recipient_email) = ${r.email}))`
}

/** One page of the recipient's notifications, newest first, optionally of one kind. */
export async function listNotifications(
  sql: Sql,
  orgId: string,
  r: Recipient,
  page: { limit: number; offset: number; kind: string | null },
): Promise<Array<Record<string, unknown>>> {
  return sql`
    SELECT id, kind, subject, body, route, related_assignment_id,
           read_at, email_sent_at, email_error, created_at,
           to_jsonb(notifications) ->> 'message_key' AS message_key,
           to_jsonb(notifications) -> 'params' AS params,
           to_jsonb(notifications) ->> 'locale' AS locale
    FROM notifications
    WHERE org_id = ${orgId} AND ${addressedTo(sql, r)}
      AND (${page.kind}::text IS NULL OR kind = ${page.kind})
    ORDER BY created_at DESC
    LIMIT ${page.limit} OFFSET ${page.offset}
  `
}

/** Total and unread counts of the recipient's notifications. */
export async function notificationCounts(
  sql: Sql,
  orgId: string,
  r: Recipient,
): Promise<{ total: number; unread: number }> {
  const rows = (await sql`
    SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE read_at IS NULL)::int AS unread
    FROM notifications
    WHERE org_id = ${orgId} AND ${addressedTo(sql, r)}
  `) as Array<{ total: number; unread: number }>
  return { total: rows.at(0)?.total ?? 0, unread: rows.at(0)?.unread ?? 0 }
}

/** Marks every unread notification of the recipient read. */
export async function markAllNotificationsRead(sql: Sql, orgId: string, r: Recipient): Promise<void> {
  await sql`UPDATE notifications SET read_at = now() WHERE org_id = ${orgId} AND ${addressedTo(sql, r)} AND read_at IS NULL`
}

/** Marks one of the recipient's notifications read. */
export async function markNotificationRead(sql: Sql, id: string, r: Recipient): Promise<void> {
  await sql`UPDATE notifications SET read_at = now() WHERE id = ${id} AND ${addressedTo(sql, r)}`
}
