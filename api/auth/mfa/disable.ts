import * as bcrypt from 'bcryptjs'
import { z } from 'zod'
import { defineRoute } from '../../../server/http/route.js'
import { httpError } from '../../../server/http/errors.js'
import { passwordHashOf } from '../../../server/auth/repo.js'
import { checkMfaCode, removeMfa } from '../../../server/auth/mfa.js'
import { audit } from '../../../server/platform/audit.js'

/**
 * POST /api/auth/mfa/disable {password, code} → { ok: true }
 * Step-up: needs the password AND the second factor (TOTP or a recovery code),
 * so a stolen password or session alone can never strip MFA.
 * 400 sso_account · 401 password_incorrect · 400 mfa_not_enabled · 401 mfa_code_invalid · 429
 */
export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  body: z.object({
    password: z.string().min(1).max(200),
    /** Current TOTP code or an unused recovery code. */
    code: z.string().min(6).max(20),
  }),
  handler: async (ctx) => {
    const p = ctx.principal
    await ctx.rateLimit({ key: `mfa-disable:${p.sub}`, windowSeconds: 300, max: 5, failClosed: true })
    const hash = await passwordHashOf(ctx.db, p.sub)
    if (hash === undefined) throw httpError.notFound()
    if (!hash) throw httpError.badRequest('sso_account')
    if (!(await bcrypt.compare(ctx.body.password, hash))) throw httpError.unauthorized('password_incorrect')
    const check = await checkMfaCode(ctx.db, p.sub, p.email, ctx.body.code)
    if (!check.ok) {
      throw check.reason === 'not_enabled'
        ? httpError.badRequest('mfa_not_enabled')
        : httpError.unauthorized('mfa_code_invalid')
    }
    await removeMfa(ctx.db, p.sub)
    await audit({
      orgId: p.org,
      userId: p.sub,
      action: 'auth.mfa_disabled',
      resourceType: 'user',
      resourceId: p.sub,
      details: { usedRecoveryCode: check.usedRecovery },
      ip: ctx.ip,
    })
    return { ok: true }
  },
})
