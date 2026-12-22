import { defineRoute } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { issueSession, SESSION_MAX_AGE_SECONDS } from '../../server/auth/tokens.js'

/**
 * POST /api/auth/refresh (Bearer <session token>) → 200 { token, expiresAt }
 *
 * Exchanges a valid session token for a new 12-hour one. The usual session
 * checks run first (signature, expiry, user active, organisation not
 * suspended, token_version not revoked). The new token keeps the original
 * sign-in time: 30 days after the last real sign-in the answer is 401
 * reauth_required and the user signs in again. API keys cannot refresh.
 */
export default defineRoute({
  auth: 'session',
  apiKeys: false,
  methods: ['POST'],
  rateLimit: (ctx) => ({ key: `refresh:${ctx.ip}`, windowSeconds: 60, max: 30 }),
  handler: async (ctx) => {
    const claims = ctx.principal.session
    if (!claims || !ctx.userId) throw httpError.unauthorized()
    if (claims.authAt + SESSION_MAX_AGE_SECONDS <= Math.floor(Date.now() / 1000))
      throw httpError.unauthorized('reauth_required')
    const session = await issueSession(
      ctx.db,
      { sub: ctx.userId, org: ctx.orgId, email: ctx.principal.email, org_region: ctx.principal.org_region },
      claims.authAt,
    )
    return { token: session.token, expiresAt: session.expiresAt }
  },
})
