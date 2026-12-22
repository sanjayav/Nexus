import { z } from 'zod'
import { defineRoute } from '../../server/http/route.js'
import { email } from '../../server/http/validate.js'
import { requestPasswordReset } from '../../server/auth/password.js'

/**
 * POST /api/auth/forgot-password {email} → 200 { ok: true }, always the same
 * answer whether or not the address has an account (no enumeration).
 * Rate limited per IP (5 / 15 min) and per address (3 / hour), fail closed.
 */
export default defineRoute({
  auth: 'public',
  methods: ['POST'],
  body: z.object({ email }),
  rateLimit: (ctx) => ({ key: `forgot:ip:${ctx.ip}`, windowSeconds: 900, max: 5, failClosed: true }),
  handler: async (ctx) => {
    await ctx.rateLimit({ key: `forgot:email:${ctx.body.email}`, windowSeconds: 3600, max: 3, failClosed: true })
    await requestPasswordReset(ctx.db, ctx.body.email, ctx.req.headers['accept-language'])
    return { ok: true }
  },
})
