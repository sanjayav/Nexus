import { defineRoute } from '../../server/http/route.js'
import { loadOverview } from '../../server/dashboard/overview.js'

/**
 * GET /api/dashboard — emissions overview for the caller's organisation
 * (server/dashboard/overview.ts). Needs `dashboard.view`; the recent audit
 * entries are included only for callers who also hold `audit.view`.
 */
export default defineRoute({
  auth: 'session',
  methods: ['GET'],
  permission: 'dashboard.view',
  handler: (ctx) => {
    ctx.header('Cache-Control', 'private, no-store')
    return loadOverview({ sql: ctx.sql, db: ctx.db, orgId: ctx.orgId, canViewAudit: ctx.can('audit.view') })
  },
})
