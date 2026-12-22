import { z } from 'zod'
import { defineRoute } from '../../../server/http/route.js'
import { httpError } from '../../../server/http/errors.js'
import { appBaseUrl } from '../../../server/platform/appUrl.js'
import { requireSso, resolveSsoUser, verifySsoState, type SsoProfile } from '../../../server/auth/sso.js'
import { bindingCookie, issueSsoExchangeCode, SSO_STATE_COOKIE, tokenCookie } from '../../../server/auth/ssoExchange.js'
import { SSO_CODE_PARAM } from '../../../shared/contracts/auth.js'

/**
 * GET /api/auth/sso/callback?code=…&state=… — WorkOS redirects the browser here.
 *
 * On success: an HttpOnly binding cookie (Path=/api/auth/sso, 60 s) and a 302
 * to `${APP_BASE_URL}/?sso_code=<one-time code>`. The URL never carries a
 * session token: the SPA swaps the code for the session with
 * POST /api/auth/sso/exchange (server/auth/ssoExchange.ts, shared/contracts/auth.ts).
 *
 * The state must come back to the browser that started the sign-in (nonce
 * cookie from /api/auth/sso/initiate) and the IdP profile must belong to the
 * connection the state names. Which user signs in: server/auth/sso.ts
 * resolveSsoUser (tenant-bound, optional auto-provisioning).
 *
 * 400 sso_state_invalid · invalid_query · 403 sso_connection_mismatch · sso_connection_unknown · sso_wrong_organisation
 * · account_deactivated · tenant_suspended · sso_provisioning_disabled · 502 upstream_failed · 503 sso_not_configured
 */
export default defineRoute({
  auth: 'public',
  methods: ['GET'],
  query: z.object({ code: z.string().min(1).max(2000), state: z.string().min(1).max(4000) }),
  rateLimit: (ctx) => ({ key: `sso-callback:${ctx.ip}`, windowSeconds: 600, max: 20 }),
  handler: async (ctx) => {
    const { workos, clientId } = requireSso()
    const state = await verifySsoState(ctx.query.state, tokenCookie(ctx.req.headers.cookie, SSO_STATE_COOKIE))
    if (!state) throw httpError.badRequest('sso_state_invalid')
    let profile: SsoProfile
    try {
      const p = (await workos.sso.getProfileAndToken({ code: ctx.query.code, clientId })).profile
      profile = { connectionId: p.connectionId, email: p.email, firstName: p.firstName, lastName: p.lastName }
    } catch (err) {
      throw httpError.badGateway('upstream_failed', { log: 'WorkOS profile exchange failed', cause: err })
    }
    const subject = await resolveSsoUser(ctx.db, state.connectionId, profile)
    const exchange = await issueSsoExchangeCode(ctx.db, subject, ctx.ip)
    ctx.header('Set-Cookie', bindingCookie(exchange.binding))
    ctx.header('Cache-Control', 'no-store')
    return ctx.send.redirect(`${appBaseUrl()}/?${SSO_CODE_PARAM}=${encodeURIComponent(exchange.code)}`)
  },
})
