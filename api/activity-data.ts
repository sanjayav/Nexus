import { z } from 'zod'
import { route, created } from '../server/http/route.js'
import { httpError } from '../server/http/errors.js'
import { q, uuid } from '../server/http/validate.js'
import { facilityExists, insertDraftActivity, listActivityData } from '../server/data/repo.js'

/**
 * /api/activity-data
 *   GET   ?facility_id&scope&period_year&period_month&status&limit   (data.view)
 *   POST  { facility_id, period_year, period_month, scope, category, … }  (data.upload)
 *
 * POST is the persistence target of the Scope 3 calculator UI: each computed
 * result becomes one activity_data row tagged with the calculator + method
 * that produced it, inserted as status='draft' — reviewers promote rows
 * through the normal workflow.
 */
const MAX_ROWS = 2000

const listQuery = z.object({
  facility_id: q.uuid().optional(),
  scope: q.int(1, 3).optional(),
  period_year: q.int(1900, 2200).optional(),
  period_month: q.int(1, 12).optional(),
  status: q.string(40).optional(),
  limit: q.int(1, 1_000_000).optional(),
})

const postBody = z.object({
  facility_id: uuid,
  period_year: z.number().int().min(2000).max(2100),
  period_month: z.number().int().min(1).max(12),
  scope: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  category: z.string().min(1).max(200),
  subcategory: z.string().max(200).optional(),
  fuel_type: z.string().max(200).optional(),
  activity_value: z.number().finite(),
  activity_unit: z.string().min(1).max(80),
  emission_factor: z.number().finite().optional(),
  ef_source: z.string().max(200).optional(),
  co2e_tonnes: z.number().finite(),
  co2: z.number().finite().optional(),
  ch4: z.number().finite().optional(),
  n2o: z.number().finite().optional(),
  notes: z.string().max(2000).optional(),
  source_calculator_id: z.string().max(120).optional(),
  source_method_id: z.string().max(120).optional(),
})

export default route({ auth: 'session' })
  .get({
    permission: 'data.view',
    query: listQuery,
    handler: (ctx) => {
      const f = ctx.query
      const limit = Math.min(f.limit ?? 500, MAX_ROWS)
      return listActivityData(ctx.sql, ctx.orgId, {
        facilityId: f.facility_id,
        scope: f.scope,
        periodYear: f.period_year,
        periodMonth: f.period_month,
        status: f.status,
        limit,
      })
    },
  })
  .post({
    permission: 'data.upload',
    body: postBody,
    handler: async (ctx) => {
      const b = ctx.body
      // The facility must belong to this organisation (no cross-tenant writes).
      if (!(await facilityExists(ctx.sql, ctx.orgId, b.facility_id))) throw httpError.notFound('facility_not_found')

      const row = await insertDraftActivity(ctx.sql, ctx.orgId, {
        facilityId: b.facility_id,
        periodYear: b.period_year,
        periodMonth: b.period_month,
        scope: b.scope,
        category: b.category,
        subcategory: b.subcategory ?? null,
        fuelType: b.fuel_type ?? null,
        activityValue: b.activity_value,
        activityUnit: b.activity_unit,
        emissionFactor: b.emission_factor ?? null,
        efSource: b.ef_source ?? null,
        co2eTonnes: b.co2e_tonnes,
        co2: b.co2 ?? 0,
        ch4: b.ch4 ?? 0,
        n2o: b.n2o ?? 0,
        submittedBy: ctx.principal.sub,
        notes: b.notes ?? null,
        sourceCalculatorId: b.source_calculator_id ?? null,
        sourceMethodId: b.source_method_id ?? null,
      })
      return created(row)
    },
  })
