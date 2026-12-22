import { z } from 'zod'
import { defineRoute } from '../../server/http/route.js'
import { completePasswordReset } from '../../server/auth/password.js'
import { PASSWORD_RULES } from '../../shared/signup.js'

/**
 * POST /api/auth/reset-password {token, password} → 200 { ok: true }
 * Single-use link; success signs the user out everywhere (sessions revoked).
 * 400 reset_invalid · reset_used · reset_expired · invalid_body · 429 rate_limited (10 / 15 min per IP).
 */
export default defineRoute({
  auth: 'public',
  methods: ['POST'],
  body: z.object({
    token: z.string().min(1).max(500),
    password: z.string().min(PASSWORD_RULES.min).max(PASSWORD_RULES.max),
  }),
  rateLimit: (ctx) => ({ key: `reset:ip:${ctx.ip}`, windowSeconds: 900, max: 10, failClosed: true }),
  handler: async (ctx) => {
    await completePasswordReset(ctx.db, ctx.body.token, ctx.body.password, ctx.ip)
    return { ok: true }
  },
})
