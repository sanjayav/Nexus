import { z } from 'zod'
import { defineRoute } from '../../server/http/route.js'
import { q } from '../../server/http/validate.js'
import { generateIxbrlDeep } from '../../server/reports/ixbrl.js'

/**
 * GET /api/ixbrl/preview?year=2026&frameworks=csrd-e1,csrd-e2&include-unapproved=1&locale=zh-CN
 * Returns the deep iXBRL document for the caller's org along with coverage
 * diagnostics. Used by the /reports/ixbrl preview UI.
 *
 * Response: { xhtml, concepts, contexts, units, warnings, coverage }
 */
const query = z.object({
  year: q.int(1990, 2100).optional(),
  frameworks: q.list(),
  'include-unapproved': q.string(8).optional(),
  locale: q.string(20).optional(),
})

export default defineRoute({
  auth: 'session',
  methods: ['GET'],
  permission: 'reports.view',
  query,
  handler: (ctx) =>
    generateIxbrlDeep({
      orgId: ctx.orgId,
      reportingYear: ctx.query.year ?? new Date().getUTCFullYear(),
      frameworkIds: ctx.query.frameworks,
      approvedOnly: ctx.query['include-unapproved'] !== '1',
      locale: ctx.query.locale ?? null,
    }),
})
