/**
 * Password reset: single-use links, 30-minute lifetime, only the SHA-256 of
 * the token is stored. Completing a reset revokes every session of the user
 * (token_version) and never re-activates a deactivated account.
 */
import crypto from 'node:crypto'
import * as bcrypt from 'bcryptjs'
import type { Sql } from '../platform/db.js'
import { appBaseUrl } from '../platform/appUrl.js'
import { httpError } from '../http/errors.js'
import { resolveLocale } from '../i18n/messages.js'
import { emailConfigured, renderPasswordResetEmail, sendEmail } from '../notify/email.js'
import { loadOrgSettings } from '../tenancy/orgSettings.js'
import { audit } from '../platform/audit.js'
import { log } from '../http/log.js'
import { findPasswordReset, findResetCandidate } from './repo.js'

export const RESET_TTL_MINUTES = 30

const hashToken = (raw: string) => crypto.createHash('sha256').update(raw).digest('hex')

/**
 * Issue and email a reset link. Silent for unknown, deactivated and SSO-only
 * addresses: the caller always answers the same (no account enumeration).
 */
export async function requestPasswordReset(sql: Sql, email: string, acceptLanguage: unknown): Promise<void> {
  // Resolved first so a misconfiguration answers the same for every address.
  const baseUrl = appBaseUrl()
  const user = await findResetCandidate(sql, email)
  if (!user || !user.password_hash) return
  const raw = crypto.randomBytes(32).toString('base64url')
  await sql.transaction((tx) => [
    // Only the newest link is honoured.
    tx`UPDATE password_resets SET used_at = now() WHERE user_id = ${user.id} AND used_at IS NULL`,
    tx`INSERT INTO password_resets (user_id, token_hash, expires_at)
       VALUES (${user.id}, ${hashToken(raw)}, now() + make_interval(mins => ${RESET_TTL_MINUTES}::int))`,
  ])
  if (!emailConfigured()) {
    // The answer stays "we sent you an email" (anti-enumeration); /api/health shows email is not configured.
    log.warn('password reset email not sent: no email provider', { user: user.id })
    return
  }
  const market = user.org_id ? (await loadOrgSettings(sql, user.org_id)).market : 'global'
  const locale = resolveLocale({ userLocale: user.locale, acceptLanguage, market })
  const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(raw)}`
  const sent = await sendEmail({ to: user.email, ...renderPasswordResetEmail(locale, { name: user.name, resetUrl }) })
  if (!sent.ok) log.error('password reset email failed', { user: user.id, provider: sent.provider })
}

/** Set a new password from a reset link. Throws 400 reset_invalid / reset_used / reset_expired. */
export async function completePasswordReset(sql: Sql, rawToken: string, password: string, ip: string): Promise<void> {
  const row = await findPasswordReset(sql, hashToken(rawToken))
  if (!row) throw httpError.badRequest('reset_invalid')
  if (row.used_at) throw httpError.badRequest('reset_used')
  if (new Date(row.expires_at) < new Date()) throw httpError.badRequest('reset_expired')
  const hash = await bcrypt.hash(password, 10)
  const out = (await sql.transaction((tx) => [
    // Consume exactly once: a racing second use updates nothing.
    tx`UPDATE password_resets SET used_at = now() WHERE id = ${row.id} AND used_at IS NULL RETURNING id`,
    tx`UPDATE users SET password_hash = ${hash}, token_version = token_version + 1
        WHERE id = ${row.user_id} AND EXISTS (SELECT 1 FROM password_resets WHERE id = ${row.id} AND used_at IS NOT NULL)
        RETURNING org_id`,
  ])) as [Array<{ id: string }>, Array<{ org_id: string }>]
  if (out[0].length === 0) throw httpError.badRequest('reset_used')
  const orgId = out[1].at(0)?.org_id
  if (orgId) {
    await audit({
      orgId,
      userId: row.user_id,
      action: 'auth.password_reset',
      resourceType: 'user',
      resourceId: row.user_id,
      details: {},
      ip,
    })
  }
}
