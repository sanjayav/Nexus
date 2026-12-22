/**
 * Per-org IM group-bot webhooks (DingTalk / Feishu / WeCom): storage and
 * test-send. URLs and secrets are write-only — callers get `publicWebhook()`
 * (masked `webhook_hint`, `has_secret`), never the stored values.
 *
 * Rows live in the primary database next to the other notification state:
 * notify() (server/notify/notify.ts) reads them from there when it fans out.
 */
import { z } from 'zod'
import type { Sql } from '../platform/db.js'
import { AppError, httpError } from '../http/errors.js'
import { encrypt } from '../platform/crypto.js'
import { firstRow } from '../platform/pgSql.js'
import {
  IM_CHANNELS,
  isAllowedWebhook,
  maskWebhookUrl,
  imConfigFromOrgRows,
  sendImNotifications,
  type ImChannel,
  type OrgChannelRow,
} from './channels.js'

const kindsSchema = z.array(z.string().min(1).max(64)).max(50).nullable()
const urlSchema = z.string().trim().url().max(1000)
const secretSchema = z.string().trim().min(1).max(500)

export const createWebhookSchema = z
  .object({
    channel: z.enum(IM_CHANNELS),
    webhook_url: urlSchema,
    secret: secretSchema.nullable().optional(),
    label: z.string().trim().max(120).nullable().optional(),
    enabled: z.boolean().optional(),
    kinds: kindsSchema.optional(),
  })
  .strict()

export const updateWebhookSchema = z
  .object({
    webhook_url: urlSchema.optional(),
    secret: secretSchema.nullable().optional(),
    label: z.string().trim().max(120).nullable().optional(),
    enabled: z.boolean().optional(),
    kinds: kindsSchema.optional(),
  })
  .strict()

export type CreateWebhookInput = z.infer<typeof createWebhookSchema>
export type UpdateWebhookInput = z.infer<typeof updateWebhookSchema>

export type StoredWebhook = OrgChannelRow & {
  id: string
  label: string | null
  webhook_hint: string | null
  last_test_at: string | null
  last_test_ok: boolean | null
  last_test_error: string | null
  created_at: string
  updated_at: string
}

export interface PublicWebhook {
  id: string
  channel: ImChannel
  label: string | null
  webhook_hint: string | null
  has_secret: boolean
  enabled: boolean
  kinds: string[] | null
  last_test_at: string | null
  last_test_ok: boolean | null
  last_test_error: string | null
  created_at: string
  updated_at: string
}

export function publicWebhook(r: StoredWebhook): PublicWebhook {
  return {
    id: r.id,
    channel: r.channel,
    label: r.label,
    webhook_hint: r.webhook_hint,
    has_secret: Boolean(r.secret_enc),
    enabled: r.enabled,
    kinds: r.kinds,
    last_test_at: r.last_test_at,
    last_test_ok: r.last_test_ok,
    last_test_error: r.last_test_error,
    created_at: r.created_at,
    updated_at: r.updated_at,
  }
}

/** Only official https robot endpoints are stored; WeCom robots have no signing secret. */
function assertChannelInput(channel: ImChannel, url: string | undefined, secret: string | null | undefined): void {
  if (url !== undefined && !isAllowedWebhook(channel, url)) {
    throw httpError.badRequest('webhook_url_not_allowed', { params: { channel } })
  }
  if (channel === 'wecom' && secret) throw httpError.badRequest('wecom_secret_unsupported')
}

export async function listWebhooks(sql: Sql, orgId: string): Promise<StoredWebhook[]> {
  return (await sql`
    SELECT id, channel, label, webhook_url_enc, webhook_hint, secret_enc, enabled, kinds,
           last_test_at, last_test_ok, last_test_error, created_at, updated_at
    FROM org_notify_channels WHERE org_id = ${orgId}
    ORDER BY channel
  `) as StoredWebhook[]
}

/** Upsert — one row per (org, channel). A re-save clears the last test result. */
export async function upsertWebhook(
  sql: Sql,
  orgId: string,
  actor: string,
  b: CreateWebhookInput,
): Promise<StoredWebhook> {
  assertChannelInput(b.channel, b.webhook_url, b.secret)
  const rows = (await sql`
    INSERT INTO org_notify_channels
      (org_id, channel, label, webhook_url_enc, webhook_hint, secret_enc, enabled, kinds, created_by, updated_by)
    VALUES
      (${orgId}, ${b.channel}, ${b.label ?? null}, ${encrypt(b.webhook_url)}, ${maskWebhookUrl(b.webhook_url)},
       ${b.secret ? encrypt(b.secret) : null}, ${b.enabled ?? true}, ${b.kinds ?? null}, ${actor}, ${actor})
    ON CONFLICT (org_id, channel) DO UPDATE SET
      label = EXCLUDED.label,
      webhook_url_enc = EXCLUDED.webhook_url_enc,
      webhook_hint = EXCLUDED.webhook_hint,
      secret_enc = EXCLUDED.secret_enc,
      enabled = EXCLUDED.enabled,
      kinds = EXCLUDED.kinds,
      last_test_at = NULL, last_test_ok = NULL, last_test_error = NULL,
      updated_at = now(),
      updated_by = EXCLUDED.updated_by
    RETURNING id, channel, label, webhook_url_enc, webhook_hint, secret_enc, enabled, kinds,
              last_test_at, last_test_ok, last_test_error, created_at, updated_at
  `) as StoredWebhook[]
  return firstRow(rows, 'upsert org_notify_channels')
}

export async function updateWebhook(
  sql: Sql,
  orgId: string,
  id: string,
  actor: string,
  b: UpdateWebhookInput,
): Promise<{ before: StoredWebhook; after: StoredWebhook }> {
  const current = (await sql`
    SELECT id, channel, label, webhook_url_enc, webhook_hint, secret_enc, enabled, kinds
    FROM org_notify_channels WHERE id = ${id} AND org_id = ${orgId}
  `) as StoredWebhook[]
  const cur = current[0]
  if (!cur) throw httpError.notFound('webhook_not_found')
  assertChannelInput(cur.channel, b.webhook_url, b.secret)
  const urlEnc = b.webhook_url !== undefined ? encrypt(b.webhook_url) : cur.webhook_url_enc
  const hint = b.webhook_url !== undefined ? maskWebhookUrl(b.webhook_url) : cur.webhook_hint
  const secretEnc = b.secret === undefined ? cur.secret_enc : b.secret ? encrypt(b.secret) : null
  const rows = (await sql`
    UPDATE org_notify_channels SET
      label = ${b.label !== undefined ? b.label : cur.label},
      webhook_url_enc = ${urlEnc},
      webhook_hint = ${hint},
      secret_enc = ${secretEnc},
      enabled = ${b.enabled ?? cur.enabled},
      kinds = ${b.kinds !== undefined ? b.kinds : cur.kinds},
      updated_at = now(),
      updated_by = ${actor}
    WHERE id = ${id} AND org_id = ${orgId}
    RETURNING id, channel, label, webhook_url_enc, webhook_hint, secret_enc, enabled, kinds,
              last_test_at, last_test_ok, last_test_error, created_at, updated_at
  `) as StoredWebhook[]
  const after = rows[0]
  // Deleted between the read and the update.
  if (!after) throw httpError.notFound('webhook_not_found')
  return { before: cur, after }
}

export async function deleteWebhook(sql: Sql, orgId: string, id: string): Promise<ImChannel> {
  const rows = (await sql`
    DELETE FROM org_notify_channels WHERE id = ${id} AND org_id = ${orgId} RETURNING channel
  `) as Array<{ channel: ImChannel }>
  if (!rows[0]) throw httpError.notFound('webhook_not_found')
  return rows[0].channel
}

export interface WebhookTestMessage {
  title: string
  body: (channel: ImChannel, orgName: string) => string
  link: string
  linkLabel: string
}

/**
 * Sends a test message through one stored row (even when disabled — admins
 * verify before switching on) and records last_test_* on it. The provider's
 * own diagnostic (e.g. `dingtalk 310000: sign not match`) is returned so the
 * admin can fix the robot configuration.
 */
export async function testWebhook(
  sql: Sql,
  orgId: string,
  id: string,
  msg: WebhookTestMessage,
): Promise<{ channel: ImChannel; ok: boolean; error?: string }> {
  const rows = (await sql`
    SELECT id, channel, webhook_url_enc, secret_enc, enabled, kinds
    FROM org_notify_channels WHERE id = ${id} AND org_id = ${orgId}
  `) as OrgChannelRow[]
  const row = rows[0]
  if (!row) throw httpError.notFound('webhook_not_found')
  const orgRows = (await sql`SELECT name FROM organisations WHERE id = ${orgId}`) as Array<{ name: string }>
  const cfg = imConfigFromOrgRows([{ ...row, enabled: true, kinds: null }], null)
  if (Object.keys(cfg).length === 0) {
    throw new AppError(409, 'webhook_unreadable', { log: `org_notify_channels ${id} could not be decrypted` })
  }
  const results = await sendImNotifications(
    {
      title: msg.title,
      body: msg.body(row.channel, orgRows[0]?.name ?? ''),
      link: msg.link,
      linkLabel: msg.linkLabel,
    },
    cfg,
  )
  const r = results[0] ?? { channel: row.channel, ok: false, error: `${row.channel} send failed` }
  const error = r.ok ? undefined : (r.error ?? `${row.channel} send failed`).slice(0, 500)
  await sql`
    UPDATE org_notify_channels
    SET last_test_at = now(), last_test_ok = ${r.ok}, last_test_error = ${error ?? null}
    WHERE id = ${id} AND org_id = ${orgId}
  `
  return { channel: row.channel, ok: r.ok, error }
}
