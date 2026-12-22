import { defineRoute } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { activeReportingYear } from '../../server/collection/repo.js'

/**
 * GET /api/reporting-year/active
 *
 * Resolves the caller org's current reporting_year — the year data entry
 * writes into (data_value.reporting_year_id). Read-only: it never creates a
 * year.
 *
 *   200 { id, year, status, period_id }
 *       The year of the org's active reporting period wins (linked through
 *       reporting_periods.reporting_year_id, or the same org + year when the
 *       link column/value isn't there yet); latest active period first.
 *       Without an active period: status 'active' preferred, then 'setup',
 *       latest year within a status (period_id null).
 *   404 { error, code: 'no_reporting_year' }
 *       the org has no open (non-published) year.
 *
 * Years are created by the period lifecycle (/api/org create-period /
 * transition-period → server/collection/periodYear.ts), never here. Published years are
 * excluded: a published year is immutable, so it is never the target for new
 * values. Only the caller org's periods and years are read.
 */
export default defineRoute({
  auth: 'session',
  methods: ['GET'],
  handler: async (ctx) => {
    const year = await activeReportingYear(ctx.sql, ctx.orgId)
    if (!year) throw httpError.notFound('no_reporting_year')
    ctx.header('Cache-Control', 'no-store')
    return year
  },
})
