import type { VercelRequest, VercelResponse } from '@vercel/node'
import { z } from 'zod'
import { getDb } from './_db.js'
import { verifyToken, cors, requirePermission } from './_auth.js'
import { audit, auditIp } from './_audit.js'
import { loadOrgSettings } from './_orgSettings.js'
import { sortFactorsByPreference, type RankableFactor } from './_efCnFactors.js'

// GET    /api/emission-factors?scope=1&category=...&region=UK&source=...
//        Rows carry `preferred: true` on the row to use for each
//        (scope, category, fuel_or_activity, region) group, and that row is
//        listed first in its group. Orgs with org_settings.market = 'cn'
//        prefer official China sources (MEE / MEE-NBS / GB/T) for CN regions
//        over IEA; rows whose notes contain '[unverified]' are never preferred.
//        &preferred_only=1 returns just the preferred row per group.
// POST   /api/emission-factors           — upsert a factor
//          body.scope_owner = 'org' (default) → this tenant's custom factor (admin.settings)
//          body.scope_owner = 'global'        → the shared library (platform.emission_factors,
//                                               held only by platform operators)
// DELETE /api/emission-factors?id=<uuid> — soft-delete; same split by the row's owner
//
// Rows: org_id IS NULL = global library (every tenant reads it); org_id = tenant.
// A tenant only ever sees global rows + its own.

const efIdSchema = z.string().uuid()

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res, req)
  if (req.method === 'OPTIONS') return res.status(204).end()

  const sql = getDb()

  try {
    if (req.method === 'GET') {
      const token = await verifyToken(req)
      if (!token) return res.status(401).json({ error: 'Unauthorized' })
      const preferredOnly = String(req.query.preferred_only ?? '0') === '1'

      const scope = req.query.scope ? Number(req.query.scope) : null
      const category = (req.query.category as string | undefined) || null
      const region = (req.query.region as string | undefined) || null
      const source = (req.query.source as string | undefined) || null

      // Include soft-deleted rows only when caller explicitly opts in
      // (e.g. an admin reviewing the deprecated set). Default to active.
      const includeInactive = String(req.query.include_inactive ?? '0') === '1'

      const rows = await sql`
        SELECT id, scope, category, subcategory, fuel_or_activity, region, unit,
               co2e_per_unit, co2_per_unit, ch4_per_unit, n2o_per_unit,
               source, source_version, valid_from, valid_to, notes,
               COALESCE(is_active, true) AS is_active, created_at,
               org_id, (org_id IS NULL) AS is_global
        FROM emission_factors
        WHERE (${scope}::int IS NULL OR scope = ${scope}::int)
          AND (${category}::text IS NULL OR category = ${category}::text)
          AND (${region}::text IS NULL OR region = ${region}::text)
          AND (${source}::text IS NULL OR source = ${source}::text)
          AND (${includeInactive}::boolean OR COALESCE(is_active, true) = true)
          AND (org_id IS NULL OR org_id = ${token.org})
        ORDER BY scope, category, fuel_or_activity, region, valid_from DESC
      ` as unknown as RankableFactor[]
      const { market } = await loadOrgSettings(sql, token.org)
      const ranked = sortFactorsByPreference(rows, market)
      return res.status(200).json(preferredOnly ? ranked.filter(r => r.preferred) : ranked)
    }

    if (req.method === 'POST') {
      const b = req.body ?? {}
      const global = b.scope_owner === 'global'
      // Global library: platform operators only. Tenant factors: the tenant's settings admins.
      const t = await requirePermission(req, res, global ? 'platform.emission_factors' : 'admin.settings')
      if (!t) return // requirePermission already sent the error

      const required = ['scope', 'category', 'fuel_or_activity', 'unit', 'co2e_per_unit', 'source', 'valid_from'] as const
      for (const k of required) {
        if (b[k] == null || b[k] === '') return res.status(400).json({ error: `${k} required` })
      }
      if (![1, 2, 3].includes(Number(b.scope))) return res.status(400).json({ error: 'scope must be 1, 2 or 3' })

      const vals = {
        scope: Number(b.scope), category: b.category, subcategory: b.subcategory ?? null,
        fuel: b.fuel_or_activity, region: b.region ?? 'GLOBAL', unit: b.unit,
        co2e: b.co2e_per_unit, co2: b.co2_per_unit ?? null, ch4: b.ch4_per_unit ?? null, n2o: b.n2o_per_unit ?? null,
        source: b.source, sver: b.source_version ?? null, vfrom: b.valid_from, vto: b.valid_to ?? null, notes: b.notes ?? null,
      }
      const inserted = (global
        ? await sql`
            INSERT INTO emission_factors
              (org_id, scope, category, subcategory, fuel_or_activity, region, unit,
               co2e_per_unit, co2_per_unit, ch4_per_unit, n2o_per_unit,
               source, source_version, valid_from, valid_to, notes)
            VALUES
              (NULL, ${vals.scope}, ${vals.category}, ${vals.subcategory}, ${vals.fuel}, ${vals.region}, ${vals.unit},
               ${vals.co2e}, ${vals.co2}, ${vals.ch4}, ${vals.n2o},
               ${vals.source}, ${vals.sver}, ${vals.vfrom}, ${vals.vto}, ${vals.notes})
            ON CONFLICT (scope, category, fuel_or_activity, region, source, source_version, valid_from) WHERE org_id IS NULL
            DO UPDATE SET
              subcategory = EXCLUDED.subcategory, unit = EXCLUDED.unit,
              co2e_per_unit = EXCLUDED.co2e_per_unit, co2_per_unit = EXCLUDED.co2_per_unit,
              ch4_per_unit = EXCLUDED.ch4_per_unit, n2o_per_unit = EXCLUDED.n2o_per_unit,
              valid_to = EXCLUDED.valid_to, notes = EXCLUDED.notes
            RETURNING id`
        : await sql`
            INSERT INTO emission_factors
              (org_id, scope, category, subcategory, fuel_or_activity, region, unit,
               co2e_per_unit, co2_per_unit, ch4_per_unit, n2o_per_unit,
               source, source_version, valid_from, valid_to, notes)
            VALUES
              (${t.org}, ${vals.scope}, ${vals.category}, ${vals.subcategory}, ${vals.fuel}, ${vals.region}, ${vals.unit},
               ${vals.co2e}, ${vals.co2}, ${vals.ch4}, ${vals.n2o},
               ${vals.source}, ${vals.sver}, ${vals.vfrom}, ${vals.vto}, ${vals.notes})
            ON CONFLICT (org_id, scope, category, fuel_or_activity, region, source, source_version, valid_from) WHERE org_id IS NOT NULL
            DO UPDATE SET
              subcategory = EXCLUDED.subcategory, unit = EXCLUDED.unit,
              co2e_per_unit = EXCLUDED.co2e_per_unit, co2_per_unit = EXCLUDED.co2_per_unit,
              ch4_per_unit = EXCLUDED.ch4_per_unit, n2o_per_unit = EXCLUDED.n2o_per_unit,
              valid_to = EXCLUDED.valid_to, notes = EXCLUDED.notes
            RETURNING id`) as Array<{ id: string }>
      await audit({
        orgId: t.org, userId: t.sub, action: global ? 'emission_factor.global_upsert' : 'emission_factor.upsert',
        resourceType: 'emission_factor', resourceId: inserted[0].id, details: { global }, ip: auditIp(req),
      })
      return res.status(201).json({ ok: true, id: inserted[0].id })
    }

    if (req.method === 'DELETE') {
      // Soft-delete only — historical activity_data may reference the row.
      const id = String(req.query.id ?? req.body?.id ?? '')
      if (!efIdSchema.safeParse(id).success) {
        return res.status(400).json({ error: 'valid id required' })
      }
      const caller = await verifyToken(req)
      if (!caller) return res.status(401).json({ error: 'Unauthorized' })
      const owner = await sql`
        SELECT org_id FROM emission_factors WHERE id = ${id} AND (org_id IS NULL OR org_id = ${caller.org})
      ` as Array<{ org_id: string | null }>
      if (owner.length === 0) return res.status(404).json({ error: 'Emission factor not found or already inactive' })
      const global = owner[0].org_id === null
      const t = await requirePermission(req, res, global ? 'platform.emission_factors' : 'admin.settings')
      if (!t) return

      const updated = (global
        ? await sql`
            UPDATE emission_factors SET is_active = false
            WHERE id = ${id} AND org_id IS NULL AND COALESCE(is_active, true) = true
            RETURNING id`
        : await sql`
            UPDATE emission_factors SET is_active = false
            WHERE id = ${id} AND org_id = ${t.org} AND COALESCE(is_active, true) = true
            RETURNING id`) as Array<{ id: string }>
      if (updated.length === 0) {
        return res.status(404).json({ error: 'Emission factor not found or already inactive' })
      }

      await audit({
        orgId: t.org,
        userId: t.sub,
        action: 'emission_factor.delete',
        resourceType: 'emission_factor',
        resourceId: id,
        details: { soft_delete: true, global },
        ip: auditIp(req),
      })

      return res.status(200).json({ ok: true })
    }

    return res.status(405).json({ error: 'Method not allowed' })
  } catch (err: unknown) {
    // eslint-disable-next-line no-console
    console.error('[emission-factors]', err instanceof Error ? err.message : err)
    return res.status(500).json({ error: 'Request failed' })
  }
}
