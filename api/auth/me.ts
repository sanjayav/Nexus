import { defineRoute } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { loadSessionUser } from '../../server/auth/sessionUser.js'

/**
 * GET /api/auth/me — the session payload (server/auth/sessionUser.ts). The SPA
 * derives every permission decision from `permissions`; an empty list means no access.
 */
export default defineRoute({
  auth: 'session',
  methods: ['GET'],
  handler: async (ctx) => {
    const user = await loadSessionUser(ctx.db, ctx.principal.sub)
    if (!user) throw httpError.notFound()
    return user
  },
})
