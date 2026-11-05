/**
 * Invitations — shared by /api/invitations (tenant admins), /api/platform/tenants
 * (first-admin invite at provisioning) and /api/auth/register (accept).
 *
 *   • The raw token exists only in the link (and in the response to the person
 *     who created it, for the copy-link fallback). The table stores SHA-256.
 *   • Status is computed: a pending row whose expires_at has passed reads as
 *     'expired' everywhere, without a background job.
 *   • One open invitation per address per organisation (partial unique index).
 */
import * as crypto from 'crypto'
import type { Sql } from './_db.js'
import { sendEmail } from './_email.js'
import { t, intlTag, normalizeLocale, type Locale } from './_i18n.js'

export const INVITE_TTL_DAYS = 7
export const MAX_INVITE_SENDS = 10

export type InvitationStatus = 'pending' | 'expired' | 'accepted' | 'revoked'

export function newInviteToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(32).toString('hex')
  return { token, hash: hashInviteToken(token) }
}

export function hashInviteToken(token: string): string {
  return crypto.createHash('sha256').update(String(token), 'utf8').digest('hex')
}

export function inviteExpiry(from = Date.now()): string {
  return new Date(from + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString()
}

export function inviteUrl(token: string): string {
  const base = (process.env.APP_BASE_URL ?? 'http://localhost:5173').replace(/\/+$/, '')
  return `${base}/register?token=${token}`
}

export function effectiveStatus(row: { status: string; expires_at: string | Date; revoked_at?: string | Date | null }): InvitationStatus {
  if (row.status === 'accepted') return 'accepted'
  if (row.status === 'revoked' || row.revoked_at) return 'revoked'
  if (row.status === 'expired') return 'expired'
  return new Date(row.expires_at).getTime() <= Date.now() ? 'expired' : 'pending'
}

/** Shape returned to tenant admins and operators (never the token or its hash). */
export interface InvitationView {
  id: string
  email: string
  name: string | null
  kind: 'member' | 'first_admin'
  status: InvitationStatus
  roleId: string | null
  roleSlug: string | null
  roleName: string | null
  entityId: string | null
  entityName: string | null
  locale: string | null
  invitedByName: string | null
  createdAt: string
  expiresAt: string
  lastSentAt: string | null
  sendCount: number
  acceptedAt: string | null
}

export async function listInvitations(sql: Sql, orgId: string, opts: { id?: string } = {}): Promise<InvitationView[]> {
  const rows = await sql`
    SELECT i.id, i.email, i.name, i.kind, i.status, i.role_id, r.slug AS role_slug, r.name AS role_name,
           i.entity_id, e.name AS entity_name, i.locale, u.name AS invited_by_name,
           i.created_at, i.expires_at, i.last_sent_at, i.send_count, i.accepted_at, i.revoked_at
    FROM invitations i
    LEFT JOIN roles r ON r.id = i.role_id AND r.org_id = i.org_id
    LEFT JOIN org_entities e ON e.id = i.entity_id AND e.org_id = i.org_id
    LEFT JOIN users u ON u.id = i.invited_by
    WHERE i.org_id = ${orgId} AND (${opts.id ?? null}::uuid IS NULL OR i.id = ${opts.id ?? null}::uuid)
    ORDER BY i.created_at DESC
    LIMIT 500
  ` as Array<Record<string, unknown>>
  return rows.map(r => ({
    id: String(r.id),
    email: String(r.email),
    name: (r.name as string | null) ?? null,
    kind: r.kind === 'first_admin' ? 'first_admin' : 'member',
    status: effectiveStatus(r as { status: string; expires_at: string; revoked_at: string | null }),
    roleId: (r.role_id as string | null) ?? null,
    roleSlug: (r.role_slug as string | null) ?? null,
    roleName: (r.role_name as string | null) ?? null,
    entityId: (r.entity_id as string | null) ?? null,
    entityName: (r.entity_name as string | null) ?? null,
    locale: (r.locale as string | null) ?? null,
    invitedByName: (r.invited_by_name as string | null) ?? null,
    createdAt: new Date(r.created_at as string).toISOString(),
    expiresAt: new Date(r.expires_at as string).toISOString(),
    lastSentAt: r.last_sent_at ? new Date(r.last_sent_at as string).toISOString() : null,
    sendCount: Number(r.send_count ?? 1),
    acceptedAt: r.accepted_at ? new Date(r.accepted_at as string).toISOString() : null,
  }))
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
}

export function renderInviteEmail(locale: Locale, a: { name: string; org: string; inviter: string; role: string; url: string; expiresAt: string }) {
  const date = new Intl.DateTimeFormat(intlTag(locale), { dateStyle: 'long' }).format(new Date(a.expiresAt))
  const p = { name: a.name, org: a.org, inviter: a.inviter, role: a.role, url: a.url, date }
  return {
    subject: t(locale, 'email.invite.subject', p),
    html: `
      <div lang="${intlTag(locale)}" style="font-family:system-ui,'PingFang SC','Microsoft YaHei',sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0f1419">
        <h2 style="color:#0F7B6F;margin:0 0 12px">${esc(t(locale, 'email.invite.heading', p))}</h2>
        <p>${esc(t(locale, 'email.invite.greeting', p))}</p>
        <p>${esc(t(locale, 'email.invite.intro', p))}</p>
        <p style="margin:24px 0"><a href="${esc(a.url)}" style="display:inline-block;background:#0F7B6F;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">${esc(t(locale, 'email.invite.cta', p))}</a></p>
        <p style="font-size:12px;color:#666">${esc(t(locale, 'email.invite.expiry', p))}</p>
        <p style="font-size:12px;color:#666;word-break:break-all">${esc(t(locale, 'email.invite.direct_link', p))}</p>
      </div>`,
    text: t(locale, 'email.invite.text', p),
  }
}

/**
 * Send the invitation email when a provider is configured. Returns whether it
 * was delivered; the caller always also gets the link for copy-and-share.
 */
export async function deliverInvitation(a: {
  email: string; name: string | null; locale: string | null; market: string | null
  orgName: string; inviterName: string; roleName: string; url: string; expiresAt: string
}): Promise<{ delivered: boolean; error?: string }> {
  if (!process.env.RESEND_API_KEY) return { delivered: false, error: 'email_not_configured' }
  const locale = normalizeLocale(a.locale) ?? (a.market === 'cn' ? 'zh' : 'en')
  const mail = renderInviteEmail(locale, {
    name: a.name || a.email, org: a.orgName, inviter: a.inviterName, role: a.roleName, url: a.url, expiresAt: a.expiresAt,
  })
  const r = await sendEmail({ to: a.email, ...mail })
  return r.ok ? { delivered: true } : { delivered: false, error: r.error }
}

/** Role display name in the invitee's language (system roles carry a zh name in shared/access). */
export function roleLabel(locale: string | null, slug: string | null, fallback: string | null, zhName?: string | null): string {
  if (normalizeLocale(locale) === 'zh' && zhName) return zhName
  return fallback ?? slug ?? ''
}
