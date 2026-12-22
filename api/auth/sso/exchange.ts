import { defineRoute } from '../../../server/http/route.js'
import { issueSignIn } from '../../../server/auth/signIn.js'
import {
  bindingFromCookieHeader,
  clearedBindingCookie,
  redeemSsoExchangeCode,
} from '../../../server/auth/ssoExchange.js'
import { ssoExchangeBody } from '../../../shared/contracts/auth.js'

/**
 * POST /api/auth/sso/exchange { code } — the SPA swaps the one-time code from
 * the SSO callback redirect for a session (shared/contracts/auth.ts).
 *
 * The code is single use, valid 60 seconds and only with the binding cookie
 * the callback set in this browser. Answer: the same session payload as every
 * other sign-in, `{ token, expiresAt, user }`; the binding cookie is cleared.
 *
 * 400 sso_code_invalid · invalid_body · 403 account_deactivated · tenant_suspended · 429 rate_limited
 */
export default defineRoute({
  auth: 'public',
  methods: ['POST'],
  body: ssoExchangeBody,
  rateLimit: (ctx) => ({ key: `sso-exchange:${ctx.ip}`, windowSeconds: 600, max: 30 }),
  handler: async (ctx) => {
    ctx.header('Cache-Control', 'no-store')
    ctx.header('Set-Cookie', clearedBindingCookie())
    const subject = await redeemSsoExchangeCode(ctx.db, ctx.body.code, bindingFromCookieHeader(ctx.req.headers.cookie))
    return issueSignIn(ctx.db, subject, { ip: ctx.ip, method: 'sso' })
  },
})
