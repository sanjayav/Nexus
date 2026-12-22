import { z } from 'zod'
import { route, created } from '../server/http/route.js'
import { AppError, httpError } from '../server/http/errors.js'
import { q, uuid } from '../server/http/validate.js'
import { audit } from '../server/platform/audit.js'
import { loadOrgSettings } from '../server/tenancy/orgSettings.js'
import { sortFactorsByPreference } from '../server/data/efCnFactors.js'
import {
  deactivateEmissionFactor,
  emissionFactorOwner,
  listEmissionFactors,
  upsertEmissionFactor,
} from '../server/data/repo.js'

/**
 * Emission-factor library.
 *
 * GET    /api/emission-factors?scope=1&category=…&region=UK&source=…&preferred_only=1&include_inactive=1
 *        Rows carry `preferred: true` on the row to use for each
 *        (scope, category, fuel_or_activity, region) group, listed first in
 *        its group. Orgs with org_settings.market = 'cn' prefer official China
 *        sources (MEE / MEE-NBS / GB/T) for CN regions over IEA; rows whose
 *        notes contain '[unverified]' are never preferred.
 * POST   /api/emission-factors — upsert a factor
 *          scope_owner 'org' (default) → this tenant's custom factor (admin.settings)
 *          scope_owner 'global'        → the shared library (platform.emission_factors,
 *                                        held only by platform operators)
 * DELETE /api/emission-factors?id=<uuid> — soft delete; same split by the row's owner
 *
 * Rows: org_id IS NULL = global library (every tenant reads it); org_id = tenant.
 * A tenant only ever sees global rows and its own.
 */
const flag = () =>
  q
    .string(5)
    .optional()
    .transform((v) => v === '1')

const listQuery = z.object({
  scope: q.int(1, 3).optional(),
  category: q.string(200).optional(),
  region: q.string(100).optional(),
  source: q.string(200).optional(),
  preferred_only: flag(),
  include_inactive: flag(),
})

const optText = (max: number) => z.string().max(max).nullable().optional()
const optNumber = z.coerce.number().finite().nullable().optional()

const upsertBody = z.object({
  scope_owner: z.enum(['org', 'global']).optional(),
  scope: z.coerce.number().int().min(1).max(3),
  category: z.string().min(1).max(200),
  subcategory: optText(200),
  fuel_or_activity: z.string().min(1).max(300),
  region: optText(100),
  unit: z.string().min(1).max(80),
  co2e_per_unit: z.coerce.number().finite(),
  co2_per_unit: optNumber,
  ch4_per_unit: optNumber,
  n2o_per_unit: optNumber,
  source: z.string().min(1).max(200),
  source_version: optText(100),
  valid_from: z.string().min(1).max(40),
  valid_to: optText(40),
  notes: optText(2000),
})

export default route({ auth: 'session' })
  .get({
    query: listQuery,
    handler: async (ctx) => {
      const f = ctx.query
      const rows = await listEmissionFactors(ctx.sql, ctx.orgId, {
        scope: f.scope,
        category: f.category,
        region: f.region,
        source: f.source,
        includeInactive: f.include_inactive,
      })
      const { market } = await loadOrgSettings(ctx.sql, ctx.orgId)
      const ranked = sortFactorsByPreference(rows, market)
      return f.preferred_only ? ranked.filter((r) => r.preferred) : ranked
    },
  })
  .post({
    // Permission depends on the target library; API keys keep working as before.
    apiKeys: true,
    body: upsertBody,
    handler: async (ctx) => {
      const b = ctx.body
      const global = b.scope_owner === 'global'
      // Global library: platform operators only. Tenant factors: the tenant's settings admins.
      ctx.requirePermission(global ? 'platform.emission_factors' : 'admin.settings')
      const v = {
        scope: b.scope,
        category: b.category,
        subcategory: b.subcategory ?? null,
        fuel: b.fuel_or_activity,
        region: b.region ?? 'GLOBAL',
        unit: b.unit,
        co2e: b.co2e_per_unit,
        co2: b.co2_per_unit ?? null,
        ch4: b.ch4_per_unit ?? null,
        n2o: b.n2o_per_unit ?? null,
        source: b.source,
        sver: b.source_version ?? null,
        vfrom: b.valid_from,
        vto: b.valid_to ?? null,
        notes: b.notes ?? null,
      }
      const id = await upsertEmissionFactor(ctx.sql, global ? null : ctx.orgId, v)
      if (!id) throw new AppError(500, 'server_error', { log: 'emission_factors upsert returned no id' })
      await audit({
        orgId: ctx.orgId,
        userId: ctx.principal.sub,
        action: global ? 'emission_factor.global_upsert' : 'emission_factor.upsert',
        resourceType: 'emission_factor',
        resourceId: id,
        details: { global },
        ip: ctx.ip,
      })
      return created({ ok: true, id })
    },
  })
  .delete({
    query: z.object({ id: q.uuid().optional() }),
    handler: async (ctx) => {
      // Soft delete only — historical activity_data may reference the row.
      const bodyId = (ctx.req.body as { id?: unknown } | undefined)?.id
      const parsed = uuid.safeParse(ctx.query.id ?? bodyId)
      if (!parsed.success) throw httpError.badRequest('invalid_query')
      const id = parsed.data
      const owner = await emissionFactorOwner(ctx.sql, ctx.orgId, id)
      if (!owner) throw httpError.notFound('emission_factor_not_found')
      const global = owner.orgId === null
      ctx.requirePermission(global ? 'platform.emission_factors' : 'admin.settings')

      if (!(await deactivateEmissionFactor(ctx.sql, id, owner))) throw httpError.notFound('emission_factor_not_found')

      await audit({
        orgId: ctx.orgId,
        userId: ctx.principal.sub,
        action: 'emission_factor.delete',
        resourceType: 'emission_factor',
        resourceId: id,
        details: { soft_delete: true, global },
        ip: ctx.ip,
      })
      return { ok: true }
    },
  })
