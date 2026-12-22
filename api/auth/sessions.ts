import { route } from '../../server/http/route.js'
import { revokeSessions } from '../../server/auth/tokens.js'
import { audit } from '../../server/platform/audit.js'

/**
 * DELETE /api/auth/sessions → 204 — sign out everywhere.
 *
 * Revokes every session of the caller, this one included (users.token_version
 * is incremented; every request checks it). The client then discards its token
 * and shows the sign-in page.
 */
export default route({ auth: 'session' }).delete({
  apiKeys: false,
  handler: async (ctx) => {
    if (!ctx.userId) return
    await revokeSessions(ctx.db, ctx.userId)
    await audit({
      orgId: ctx.orgId,
      userId: ctx.userId,
      action: 'auth.sessions_revoked',
      resourceType: 'user',
      resourceId: ctx.userId,
      details: {},
      ip: ctx.ip,
    })
  },
})
