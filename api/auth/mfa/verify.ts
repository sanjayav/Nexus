import { z } from 'zod'
import { defineRoute } from '../../../server/http/route.js'
import { httpError } from '../../../server/http/errors.js'
import { verifyPurposeToken } from '../../../server/auth/tokens.js'
import { checkMfaCode } from '../../../server/auth/mfa.js'
import { findUserById } from '../../../server/auth/repo.js'
import { issueSignIn } from '../../../server/auth/signIn.js'

/**
 * POST /api/auth/mfa/verify {tempToken, code} — sign-in step 2.
 * The temp token is the purpose='mfa' JWT from login / phone / SSO (never a
 * session). → 200 { token, expiresAt, usedRecoveryCode, user }
 * 401 mfa_session_expired · 401 account_unavailable · 403 tenant_suspended ·
 * 400 mfa_not_enabled · 400 mfa_code_invalid · 429 rate_limited (10 per 5 min per user)
 */
export default defineRoute({
  auth: 'public',
  methods: ['POST'],
  body: z.object({ tempToken: z.string().min(1).max(2000), code: z.string().min(6).max(20) }),
  handler: async (ctx) => {
    const claims = await verifyPurposeToken(ctx.body.tempToken, 'mfa')
    if (!claims) throw httpError.unauthorized('mfa_session_expired')
    // 6-digit codes are guessable within a 5-minute token: cap attempts per user.
    await ctx.rateLimit({ key: `mfa:${claims.sub}`, windowSeconds: 300, max: 10, failClosed: true })
    const user = await findUserById(ctx.db, claims.sub)
    if (!user || user.is_active === false || user.org_id !== claims.org)
      throw httpError.unauthorized('account_unavailable')
    if (user.org_status === 'suspended') throw httpError.forbidden('tenant_suspended')
    const check = await checkMfaCode(ctx.db, user.id, user.email, ctx.body.code)
    if (!check.ok) throw httpError.badRequest(check.reason === 'not_enabled' ? 'mfa_not_enabled' : 'mfa_code_invalid')
    const session = await issueSignIn(
      ctx.db,
      { userId: user.id, orgId: user.org_id, email: user.email, region: user.org_region },
      { ip: ctx.ip, method: 'mfa' },
    )
    return {
      token: session.token,
      expiresAt: session.expiresAt,
      usedRecoveryCode: check.usedRecovery,
      user: session.user,
    }
  },
})
