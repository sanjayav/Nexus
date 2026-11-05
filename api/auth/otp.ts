import type { VercelRequest, VercelResponse } from '@vercel/node'
import { z } from 'zod'
import { getDb } from '../_db.js'
import { cors, signToken, signPurposeToken } from '../_auth.js'
import { checkRateLimit, clientIp } from '../_rateLimit.js'
import { audit } from '../_audit.js'
import { loadSessionUser } from '../_session.js'
import { smsSender, hashCode, codesMatch, randomCode } from '../_sms.js'
import { PHONE_COUNTRY_CODES, OTP_RULES, toE164, maskE164 } from '../../shared/phone.js'
import { orgRegion } from '../../shared/regions.js'

/**
 * POST /api/auth/otp — phone number + SMS code sign-in (mainland China, HK, Macau).
 *
 *   { action: 'send',   countryCode, phone }        → 200 { sent, resendIn, expiresIn, demo, maskedPhone }
 *   { action: 'verify', countryCode, phone, code }  → 200 { token, user } | { mfaRequired, tempToken }
 *
 * Rules (shared/phone.ts OTP_RULES): one send per number per 60 s, a code
 * lives 5 minutes, 5 wrong tries burn it, first success consumes it. Sends are
 * also capped per number (5 / hour) and per IP (10 / 10 min); verifies per IP
 * (20 / 5 min) and per number (10 / 5 min). All auth buckets fail closed.
 *
 * `send` answers identically whether or not the number has an account (a row
 * is written either way; unknown numbers can never verify), so the endpoint
 * cannot be used to discover who is a customer.
 *
 * Delivery (api/_sms.ts): outside production without a provider the demo
 * sender is used and the code is 000000. In production without a configured
 * provider both actions return 503 `sms_not_configured`.
 */
const base = {
  countryCode: z.enum(PHONE_COUNTRY_CODES),
  phone: z.string().min(1).max(32),
}
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('send'), ...base }),
  z.object({ action: z.literal('verify'), ...base, code: z.string().regex(/^\d{6}$/) }),
])

function locale(req: VercelRequest): 'en' | 'zh' {
  const h = String(req.headers['accept-language'] ?? '')
  return h.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res, req)
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const ip = clientIp(req)
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input', code: 'invalid_input' })
  const body = parsed.data
  const phone = toE164(body.countryCode, body.phone)
  if (!phone) return res.status(400).json({ error: 'Enter a valid mobile number.', code: 'phone_invalid' })

  const sender = smsSender()
  if (!sender) {
    return res.status(503).json({ error: 'SMS sign-in is not configured on this deployment.', code: 'sms_not_configured' })
  }

  const sql = getDb()

  if (body.action === 'send') {
    if (!await checkRateLimit(req, res, { key: `otp:send:ip:${ip}`, windowSeconds: 600, max: 10, failClosed: true })) return
    if (!await checkRateLimit(req, res, { key: `otp:send:phone:${phone}`, windowSeconds: 3600, max: 5, failClosed: true })) return
    try {
      const last = await sql`
        SELECT EXTRACT(EPOCH FROM (now() - created_at))::int AS age
          FROM auth_phone_codes WHERE phone = ${phone}
         ORDER BY created_at DESC LIMIT 1
      ` as Array<{ age: number }>
      if (last[0] && last[0].age < OTP_RULES.resendSeconds) {
        const retryAfter = OTP_RULES.resendSeconds - last[0].age
        res.setHeader('Retry-After', String(retryAfter))
        return res.status(429).json({ error: 'Please wait before requesting another code.', code: 'resend_too_soon', retryAfter })
      }

      const users = await sql`
        SELECT u.id, u.org_id FROM users u
          JOIN organisations o ON o.id = u.org_id
         WHERE u.phone = ${phone} AND u.is_active = true
           AND COALESCE(to_jsonb(o)->>'status', 'active') = 'active'
         LIMIT 1
      ` as Array<{ id: string; org_id: string }>
      const user = users[0] ?? null

      // Only numbers with an account receive an SMS; everyone gets the same answer.
      const code = user ? await sender.sendCode(phone, locale(req)) : randomCode()
      await sql.transaction(tx => [
        tx`UPDATE auth_phone_codes SET consumed_at = now() WHERE phone = ${phone} AND consumed_at IS NULL`,
        tx`INSERT INTO auth_phone_codes (phone, user_id, code_hash, provider, expires_at, ip_address)
           VALUES (${phone}, ${user?.id ?? null}, ${hashCode(phone, code)}, ${sender.id},
                   now() + ${OTP_RULES.ttlSeconds}::int * interval '1 second', ${ip})`,
      ])
      if (user) {
        await audit({ orgId: user.org_id, userId: user.id, action: 'auth.otp.sent', resourceType: 'user', resourceId: user.id, details: { provider: sender.id }, ip })
      }
      return res.status(200).json({
        sent: true,
        resendIn: OTP_RULES.resendSeconds,
        expiresIn: OTP_RULES.ttlSeconds,
        demo: sender.demo,
        maskedPhone: maskE164(phone),
      })
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[auth/otp send]', err instanceof Error ? err.message : err)
      return res.status(500).json({ error: 'Could not send the code.', code: 'send_failed' })
    }
  }

  // ── verify ──
  if (!await checkRateLimit(req, res, { key: `otp:verify:ip:${ip}`, windowSeconds: 300, max: 20, failClosed: true })) return
  if (!await checkRateLimit(req, res, { key: `otp:verify:phone:${phone}`, windowSeconds: 300, max: 10, failClosed: true })) return
  const invalid = (attemptsLeft?: number) =>
    res.status(401).json({ error: 'The code is incorrect or has expired.', code: 'code_invalid', ...(attemptsLeft != null ? { attemptsLeft } : {}) })
  try {
    const rows = await sql`
      SELECT id, user_id, code_hash, attempts FROM auth_phone_codes
       WHERE phone = ${phone} AND consumed_at IS NULL AND expires_at > now()
       ORDER BY created_at DESC LIMIT 1
    ` as Array<{ id: string; user_id: string | null; code_hash: string; attempts: number }>
    const row = rows[0]
    if (!row) return invalid()

    if (!codesMatch(row.code_hash, hashCode(phone, body.code))) {
      // Count the failure atomically; the 5th wrong try burns the code.
      const upd = await sql`
        UPDATE auth_phone_codes
           SET attempts = attempts + 1,
               consumed_at = CASE WHEN attempts + 1 >= ${OTP_RULES.maxAttempts} THEN now() ELSE consumed_at END
         WHERE id = ${row.id} AND consumed_at IS NULL
         RETURNING attempts
      ` as Array<{ attempts: number }>
      const used = upd[0]?.attempts ?? OTP_RULES.maxAttempts
      if (used >= OTP_RULES.maxAttempts) {
        return res.status(429).json({ error: 'Too many wrong codes. Request a new one.', code: 'too_many_attempts' })
      }
      return invalid(OTP_RULES.maxAttempts - used)
    }

    // Consume exactly once (a parallel verify with the same code loses).
    const consumed = await sql`
      UPDATE auth_phone_codes SET consumed_at = now()
       WHERE id = ${row.id} AND consumed_at IS NULL RETURNING id
    ` as Array<{ id: string }>
    if (!consumed[0] || !row.user_id) return invalid()

    const users = await sql`
      SELECT u.id, u.org_id, u.email, u.is_active, o.region,
             COALESCE(to_jsonb(o)->>'status', 'active') AS org_status
        FROM users u JOIN organisations o ON o.id = u.org_id
       WHERE u.id = ${row.user_id} AND u.phone = ${phone}
    ` as Array<{ id: string; org_id: string; email: string; is_active: boolean; region: string | null; org_status: string }>
    const user = users[0]
    if (!user || user.is_active === false) return invalid()
    if (user.org_status !== 'active') return res.status(403).json({ error: 'This organisation is suspended.', code: 'org_suspended' })

    const region = orgRegion(user.region)
    const mfa = await sql`SELECT enabled FROM user_mfa WHERE user_id = ${user.id} LIMIT 1` as Array<{ enabled: boolean }>
    if (mfa[0]?.enabled) {
      const tempToken = await signPurposeToken({ sub: user.id, org: user.org_id, email: user.email, org_region: region, purpose: 'mfa' }, '5m')
      return res.status(200).json({ mfaRequired: true, tempToken })
    }

    await sql`UPDATE users SET last_login = now() WHERE id = ${user.id}`
    await audit({ orgId: user.org_id, userId: user.id, action: 'auth.login', resourceType: 'user', resourceId: user.id, details: { method: 'phone' }, ip })
    const token = await signToken({ sub: user.id, org: user.org_id, email: user.email, org_region: region })
    const sessionUser = await loadSessionUser(sql, user.id)
    return res.status(200).json({ token, user: sessionUser })
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[auth/otp verify]', err instanceof Error ? err.message : err)
    return res.status(500).json({ error: 'Sign-in failed.', code: 'verify_failed' })
  }
}
