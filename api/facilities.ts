import { defineRoute } from '../server/http/route.js'
import { listFacilities } from '../server/data/repo.js'

/**
 * /api/facilities
 *   GET → facilities in the caller's organisation (active first). Gated `data.view`.
 *
 * Used by the calculator save-to-activity-data modal and facility pickers.
 */
export default defineRoute({
  auth: 'session',
  methods: ['GET'],
  permission: 'data.view',
  handler: (ctx) => listFacilities(ctx.sql, ctx.orgId),
})
