import { z } from 'zod'
import { defineRoute } from '../../../server/http/route.js'
import { httpError } from '../../../server/http/errors.js'
import { mfaRowOf } from '../../../server/auth/repo.js'
import { confirmEnrollment } from '../../../server/auth/mfa.js'

/**
 * POST /api/auth/mfa/verify-enroll {code} → { ok: true }
 * The first code from the authenticator switches MFA on.
 * 400 mfa_not_pending · 409 mfa_already_enabled · 400 mfa_code_invalid · 429 rate_limited
 */
export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  body: z.object({ code: z.string().min(6).max(8) }),
  handler: async (ctx) => {
    const userId = ctx.principal.sub
    await ctx.rateLimit({ key: `mfa-enroll-verify:${userId}`, windowSeconds: 300, max: 10, failClosed: true })
    const row = await mfaRowOf(ctx.db, userId)
    if (!row) throw httpError.badRequest('mfa_not_pending')
    if (row.enabled) throw httpError.conflict('mfa_already_enabled')
    if (!(await confirmEnrollment(ctx.db, userId, ctx.principal.email, row.secret_enc, ctx.body.code))) {
      throw httpError.badRequest('mfa_code_invalid')
    }
    return { ok: true }
  },
})
