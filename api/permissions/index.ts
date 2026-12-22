import { defineRoute } from '../../server/http/route.js'
import { listPermissionCatalogue } from '../../server/access/repo.js'

/** GET /api/permissions — the permission catalogue (any signed-in member). */
export default defineRoute({
  auth: 'session',
  methods: ['GET'],
  handler: (ctx) => listPermissionCatalogue(ctx.db),
})
