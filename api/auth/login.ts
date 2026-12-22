import crypto from 'node:crypto'
import * as bcrypt from 'bcryptjs'
import { z } from 'zod'
import { defineRoute } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { email } from '../../server/http/validate.js'
import { findUserByEmail } from '../../server/auth/repo.js'
import { completeSignIn } from '../../server/auth/signIn.js'

/**
 * POST /api/auth/login {email, password}
 *   → 200 { token, expiresAt, user } or { mfaRequired: true, tempToken } (server/auth/signIn.ts)
 *   401 invalid_credentials · 403 account_deactivated · 403 tenant_suspended
 *
 * Rate limits run BEFORE bcrypt and fail closed: per client IP, and per target
 * account so rotating IPs cannot brute-force one mailbox. Unknown addresses
 * and accounts without a password (SSO-provisioned) still pay one bcrypt
 * comparison and answer invalid_credentials, and deactivation / suspension
 * are reported only after the right password — so the answer never reveals
 * which addresses have an account.
 */
const body = z.object({ email, password: z.string().min(1).max(200) })

/** A bcrypt hash of a random value at the same cost as real hashes: equal work for unknown accounts. */
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(24).toString('base64url'), 10)

export default defineRoute({
  auth: 'public',
  methods: ['POST'],
  body,
  rateLimit: (ctx) => ({ key: `login:ip:${ctx.ip}`, windowSeconds: 60, max: 10, failClosed: true }),
  handler: async (ctx) => {
    const { email: address, password } = ctx.body
    await ctx.rateLimit({ key: `login:acct:${address}`, windowSeconds: 300, max: 20, failClosed: true })
    const user = await findUserByEmail(ctx.db, address)
    // SSO-provisioned users have an empty password hash: they sign in through their IdP.
    const hash = user?.password_hash || DUMMY_HASH
    const matches = await bcrypt.compare(password, hash)
    if (!user || !user.password_hash || !matches) throw httpError.unauthorized('invalid_credentials')
    if (user.is_active === false) throw httpError.forbidden('account_deactivated')
    if (user.org_status === 'suspended') throw httpError.forbidden('tenant_suspended')
    return completeSignIn(
      ctx.db,
      { userId: user.id, orgId: user.org_id, email: user.email, region: user.org_region },
      { ip: ctx.ip, method: 'password' },
    )
  },
})
