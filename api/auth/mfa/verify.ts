import type { VercelRequest, VercelResponse } from '@vercel/node'
import { z } from 'zod'
import { getDb } from '../../_db.js'
import { cors, signToken, verifyPurposeToken } from '../../_auth.js'
import { checkMfaCode } from '../../_mfa.js'
import { checkRateLimit } from '../../_rateLimit.js'
import { loadSessionUser } from '../../_session.js'
import { orgRegion } from '../../../shared/regions.js'

const schema = z.object({
  tempToken: z.string().min(1).max(2000),
  code: z.string().min(6).max(20),
})

/**
 * POST /api/auth/mfa/verify
 * Body: { tempToken, code }. Consumes the short-lived MFA challenge token
 * issued by /api/auth/login (typ 'purpose', purpose 'mfa' — never accepted as a
 * session) plus the user's TOTP code (or a recovery code), and on success
 * returns the full session JWT + session payload.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res, req)
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  let body: { tempToken: string; code: string }
  try {
    body = schema.parse(req.body)
  } catch (e) {
    if (e instanceof z.ZodError) return res.status(400).json({ error: 'Invalid input', issues: e.issues })
    throw e
  }

  const purposeToken = await verifyPurposeToken(body.tempToken, 'mfa')
  if (!purposeToken) return res.status(401).json({ error: 'MFA session expired. Sign in again.' })

  // 6-digit codes are guessable within a 5-minute token: cap attempts per user.
  const allowed = await checkRateLimit(req, res, {
    key: `mfa:${purposeToken.sub}`, windowSeconds: 300, max: 10, failClosed: true,
  })
  if (!allowed) return

  const sql = getDb()
  try {
    const active = await sql`SELECT is_active, org_id FROM users WHERE id = ${purposeToken.sub}` as Array<{ is_active: boolean; org_id: string }>
    if (!active[0] || active[0].is_active === false || active[0].org_id !== purposeToken.org) {
      return res.status(401).json({ error: 'Account unavailable' })
    }

    const check = await checkMfaCode(sql, purposeToken.sub, purposeToken.email, body.code)
    if (!check.ok) {
      return check.reason === 'not_enabled'
        ? res.status(400).json({ error: 'MFA not enabled for this account.' })
        : res.status(400).json({ error: 'Invalid code.' })
    }

    await sql`UPDATE users SET last_login = now() WHERE id = ${purposeToken.sub}`
    const user = await loadSessionUser(sql, purposeToken.sub)
    if (!user) return res.status(404).json({ error: 'User not found' })

    const regionRows = await sql`SELECT region FROM organisations WHERE id = ${user.orgId}` as Array<{ region: string | null }>
    const r = regionRows[0]?.region
    const sessionToken = await signToken({
      sub: user.id,
      org: user.orgId,
      email: user.email,
      org_region: orgRegion(r),
    })

    return res.status(200).json({ token: sessionToken, usedRecoveryCode: check.usedRecovery, user })
  } catch (err: unknown) {
    // eslint-disable-next-line no-console
    console.error('[auth/mfa/verify]', err instanceof Error ? err.message : err)
    return res.status(500).json({ error: 'MFA verification failed' })
  }
}
