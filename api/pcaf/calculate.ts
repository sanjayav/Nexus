import { z } from 'zod'
import { defineRoute } from '../../server/http/route.js'
import { httpError } from '../../server/http/errors.js'
import { PCAF_ASSET_CLASSES, PCAF_METHODOLOGY_URL, computePcaf, negativePcafInputs } from '../../shared/calc/pcaf.js'

/**
 * POST /api/pcaf/calculate — financed emissions for one holding, computed by
 * the same shared/calc/pcaf.ts the asset calculator previews with.
 *
 * Body: { assetClass, inputs, reportingYear }
 * Returns: PcafResult (attribution factor, financed emissions per scope,
 *   total, data-quality score, rationale, warnings) + methodologyUrl.
 *
 * Does NOT persist — POST /api/pcaf/assets handles persistence so the user
 * can preview before saving. Negative numeric inputs → 400 `pcaf_negative_input`.
 */
const body = z.object({
  assetClass: z.enum(PCAF_ASSET_CLASSES),
  inputs: z.record(z.string().max(100), z.unknown()),
  reportingYear: z.number().int().min(1990).max(2100),
})

export default defineRoute({
  auth: 'session',
  methods: ['POST'],
  permission: 'calculators.edit',
  body,
  handler: (ctx) => {
    const negative = negativePcafInputs(ctx.body.inputs)
    if (negative.length > 0) {
      throw httpError.badRequest('pcaf_negative_input', {
        params: { field: negative[0] },
        details: { fields: negative },
      })
    }
    return { ...computePcaf(ctx.body.assetClass, ctx.body.inputs), methodologyUrl: PCAF_METHODOLOGY_URL }
  },
})
