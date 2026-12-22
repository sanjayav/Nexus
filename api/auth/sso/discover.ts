import { z } from 'zod'
import { defineRoute } from '../../../server/http/route.js'
import { log } from '../../../server/http/log.js'
import { connectionForDomain, emailDomain, getWorkOS } from '../../../server/auth/sso.js'

/**
 * GET /api/auth/sso/discover?email=… → { ssoAvailable: false } | { ssoAvailable: true, connectionId, providerName }
 *
 * Public lookup for the login page: does the address's domain have an active
 * SSO connection? Always 200 — with SSO unconfigured or the lookup failing the
 * answer is `ssoAvailable: false` and the page keeps the password form.
 */
export default defineRoute({
  auth: 'public',
  methods: ['GET'],
  query: z.object({ email: z.string().max(320).optional() }),
  rateLimit: (ctx) => ({ key: `sso-discover:${ctx.ip}`, windowSeconds: 60, max: 30 }),
  handler: async (ctx) => {
    const domain = emailDomain(ctx.query.email ?? '')
    if (!domain || !getWorkOS()) return { ssoAvailable: false }
    try {
      const conn = await connectionForDomain(ctx.db, domain)
      if (!conn) return { ssoAvailable: false }
      return { ssoAvailable: true, connectionId: conn.connectionId, providerName: conn.provider }
    } catch (err) {
      log.warn('sso discovery lookup failed', { requestId: ctx.requestId, err })
      return { ssoAvailable: false }
    }
  },
})
