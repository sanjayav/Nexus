import { defineRoute } from '../../server/http/route.js'
import { listImports } from '../../server/connectors/repo.js'

/** GET /api/connectors/imports — the organisation's last 100 file imports. */
export default defineRoute({
  auth: 'session',
  methods: ['GET'],
  permission: 'data.view',
  handler: (ctx) => listImports(ctx.sql, ctx.orgId),
})
