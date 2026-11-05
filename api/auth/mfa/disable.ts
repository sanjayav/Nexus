import type { VercelRequest, VercelResponse } from '@vercel/node'
import * as bcrypt from 'bcryptjs'
import { z } from 'zod'
import { getDb } from '../../_db.js'
import { cors, verifyToken } from '../../_auth.js'
import { checkMfaCode } from '../../_mfa.js'
import { checkRateLimit } from '../../_rateLimit.js'
import { audit, auditIp } from '../../_audit.js'

const schema = z.object({
  password: z.string().min(1).max(200),
  /** Current TOTP code or an unused recovery code. */
  code: z.string().min(6).max(20),
})

/**
 * POST /api/auth/mfa/disable
 * Body: { password, code }. Turning MFA off is a step-up action: it needs the
 * password AND proof of the second factor, so a stolen password alone (or a
 * stolen session) can never strip MFA from an account.
 * Deletes the user_mfa row so a fresh enroll starts from scratch.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res, req)
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const token = await verifyToken(req)
  if (!token) return res.status(401).json({ error: 'Unauthorized' })

  let body: { password: string; code: string }
  try {
    body = schema.parse(req.body)
  } catch (e) {
    if (e instanceof z.ZodError) return res.status(400).json({ error: 'Password and current MFA code required', issues: e.issues })
    throw e
  }

  const allowed = await checkRateLimit(req, res, { key: `mfa-disable:${token.sub}`, windowSeconds: 300, max: 5, failClosed: true })
  if (!allowed) return

  const sql = getDb()
  try {
    const rows = (await sql`
      SELECT password_hash FROM users WHERE id = ${token.sub} LIMIT 1
    `) as Array<{ password_hash: string | null }>
    if (rows.length === 0) return res.status(404).json({ error: 'User not found' })

    const hash = rows[0].password_hash
    if (!hash || hash.length === 0) {
      return res.status(400).json({ error: 'SSO accounts cannot disable MFA here.' })
    }
    if (!bcrypt.compareSync(body.password, hash)) {
      return res.status(401).json({ error: 'Incorrect password.' })
    }
    const check = await checkMfaCode(sql, token.sub, token.email, body.code)
    if (!check.ok) {
      return check.reason === 'not_enabled'
        ? res.status(400).json({ error: 'MFA is not enabled.' })
        : res.status(401).json({ error: 'Invalid MFA code.' })
    }

    await sql`DELETE FROM user_mfa WHERE user_id = ${token.sub}`
    await audit({
      orgId: token.org, userId: token.sub, action: 'auth.mfa_disabled',
      resourceType: 'user', resourceId: token.sub, details: { usedRecoveryCode: check.usedRecovery }, ip: auditIp(req),
    })
    return res.status(200).json({ ok: true })
  } catch (err: unknown) {
    // eslint-disable-next-line no-console
    console.error('[auth/mfa/disable]', err instanceof Error ? err.message : err)
    return res.status(500).json({ error: 'Could not disable MFA' })
  }
}
