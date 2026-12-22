import { defineRoute, created } from '../../server/http/route.js'
import { syncScope3, syncScope3Schema } from '../../server/pcaf/service.js'

/**
 * POST /api/pcaf/sync-scope3 (calculators.edit)
 *   { reportingYear, facilityId, periodMonth? = 12 }
 *
 * Aggregates the org's PCAF portfolio for the year into one draft
 * activity_data row (scope 3, Cat 15 — Investments) on the given facility,
 * which the standard reporting workflow pulls into ESRS E1-6 / GRI 305-3 /
 * ISSB disclosures after review. → 201 { ok, activity_data_id, asset_count,
 * total_financed_emissions, weighted_data_quality }
 */
export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  permission: 'calculators.edit',
  body: syncScope3Schema,
  handler: async (ctx) => created(await syncScope3(ctx.sql, ctx.orgId, ctx.userId, ctx.body)),
})
