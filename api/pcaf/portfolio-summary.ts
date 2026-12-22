import { defineRoute } from '../../server/http/route.js'
import { q, query } from '../../server/http/validate.js'
import { portfolioSummary } from '../../server/pcaf/service.js'

/**
 * GET /api/pcaf/portfolio-summary?year=2026 (data.view)
 *
 * Totals per scope, per-asset-class breakdown, financed-emissions-weighted
 * data-quality score, reported vs estimated coverage and the top 10 emitters.
 */
export default defineRoute({
  auth: 'session',
  methods: ['GET'],
  permission: 'data.view',
  query: query({ year: q.int(1990, 2100).optional() }),
  handler: (ctx) => portfolioSummary(ctx.sql, ctx.orgId, ctx.query.year ?? new Date().getFullYear()),
})
