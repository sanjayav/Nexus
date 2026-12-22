import { z } from 'zod'
import { defineRoute } from '../../server/http/route.js'
import { AppError, httpError } from '../../server/http/errors.js'
import type { Sql } from '../../server/platform/db.js'
import {
  SCOPE3_SHARED_METHODS,
  findScope3Method,
  type Scope3EfLookup,
  type Scope3EfRow,
} from '../../shared/calc/scope3.js'
import { sortFactorsByPreference } from '../../server/data/efCnFactors.js'
import { calculatorFactors } from '../../server/data/repo.js'
import { loadOrgSettings } from '../../server/tenancy/orgSettings.js'

/**
 * POST /api/calculators/compute — Scope 3 result for one calculator method.
 * Body: { calculatorId, methodId, inputs } → { co2e_tonnes, ef_used?, breakdown?, notes? }.
 * Gated `calculators.edit`.
 *
 * The arithmetic and factor tables are shared with the browser calculators
 * (shared/calc/scope3.ts), so the same inputs give the same figure on both
 * sides. Server computation covers Category 1 (purchased goods), 6 (business
 * travel) and 7 (employee commuting); the other GHG Protocol categories
 * answer 501 `calculator_not_server_computable` and are computed in the
 * calculator UI. Library factors come from the organisation's emission-factor
 * library with the same preference ranking as /api/emission-factors; when no
 * factor matches, the request fails with 422 `emission_factor_unavailable`
 * rather than computing with a placeholder.
 */
const body = z.object({
  calculatorId: z.string(),
  methodId: z.string(),
  inputs: z.record(z.string(), z.union([z.string(), z.number()])),
})

const SCOPE3_CALCULATOR_ID = /^scope3_cat(0[1-9]|1[0-5])$/

/** Emission-factor lookup against the organisation's library (global + own rows). */
function efLookup(sql: Sql, orgId: string): Scope3EfLookup {
  return async (q) => {
    const category = q.category ?? null
    const region = q.region ?? null
    const rows = await calculatorFactors(sql, orgId, { scope: q.scope, category, region })
    const { market } = await loadOrgSettings(sql, orgId)
    const ranked = sortFactorsByPreference(rows, market)
    const row =
      (q.fuel_or_activity ? ranked.find((r) => r.fuel_or_activity === q.fuel_or_activity) : undefined) ?? ranked[0]
    const value = row ? Number(row.co2e_per_unit) : Number.NaN
    if (!row || !Number.isFinite(value)) {
      throw httpError.unprocessable('emission_factor_unavailable', {
        details: { category, fuel_or_activity: q.fuel_or_activity ?? null, region },
      })
    }
    const ef: Scope3EfRow = {
      scope: q.scope,
      category: row.category,
      fuel_or_activity: row.fuel_or_activity,
      region: row.region,
      unit: row.unit ?? undefined,
      co2e_per_unit: value,
      source: row.source,
      source_version: row.source_version ?? undefined,
      notes: row.notes ?? undefined,
    }
    return ef
  }
}

export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  permission: 'calculators.edit',
  body,
  handler: async (ctx) => {
    const { calculatorId, methodId, inputs } = ctx.body
    const method = findScope3Method(calculatorId, methodId)
    if (method) return method(inputs, efLookup(ctx.sql, ctx.orgId))
    if (
      SCOPE3_CALCULATOR_ID.test(calculatorId) &&
      !Object.prototype.hasOwnProperty.call(SCOPE3_SHARED_METHODS, calculatorId)
    ) {
      throw new AppError(501, 'calculator_not_server_computable', { details: { calculatorId } })
    }
    throw httpError.badRequest('unknown_calculator_method', { details: { calculatorId, methodId } })
  },
})
