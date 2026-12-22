import { defineRoute } from '../../../server/http/route.js'
import { httpError } from '../../../server/http/errors.js'
import { mfaRowOf, passwordHashOf } from '../../../server/auth/repo.js'
import { startEnrollment } from '../../../server/auth/mfa.js'

/**
 * POST /api/auth/mfa/enroll → { otpauthUri, secret, recoveryCodes }
 * Recovery codes are shown ONCE. 409 mfa_already_enabled (disable first);
 * 400 sso_account (SSO users manage MFA at their identity provider).
 */
export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  rateLimit: (ctx) => ({ key: `mfa-enroll:${ctx.ip}`, windowSeconds: 600, max: 20 }),
  handler: async (ctx) => {
    const userId = ctx.principal.sub
    const hash = await passwordHashOf(ctx.db, userId)
    if (hash === undefined) throw httpError.notFound()
    if (!hash) throw httpError.badRequest('sso_account')
    if ((await mfaRowOf(ctx.db, userId))?.enabled) throw httpError.conflict('mfa_already_enabled')
    return startEnrollment(ctx.db, userId, ctx.principal.email)
  },
})
