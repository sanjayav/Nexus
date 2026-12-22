import { defineRoute } from '../../../server/http/route.js'
import { mfaRowOf } from '../../../server/auth/repo.js'

/** GET /api/auth/mfa/status → { enrolled, enabled, lastUsedAt } for the signed-in user. */
export default defineRoute({
  auth: 'session',
  methods: ['GET'],
  handler: async (ctx) => {
    const row = await mfaRowOf(ctx.db, ctx.principal.sub)
    return row
      ? { enrolled: true, enabled: row.enabled, lastUsedAt: row.last_used_at }
      : { enrolled: false, enabled: false, lastUsedAt: null }
  },
})
