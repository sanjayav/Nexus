/** Materiality assessments: view `materiality-assessments`, actions upsert / finalize. */
import { created } from '../../http/route.js'
import { firstRow } from '../../platform/pgSql.js'
import { audit } from '../../platform/audit.js'
import { finalizeMaterialityBody, upsertMaterialityAssessmentBody } from '../../../shared/contracts/org.js'
import { orgAction, viewQuery, VIEW } from '../kit.js'

export const views = {
  'materiality-assessments': orgAction({
    permission: VIEW,
    schema: viewQuery('materiality-assessments', {}),
    run: async (ctx) => ctx.sql`
      SELECT id, framework_id, label, kind, status, methodology, conducted_by, conducted_on,
             stakeholders_engaged, created_at, updated_at
      FROM materiality_assessments WHERE org_id = ${ctx.orgId}
      ORDER BY created_at DESC
    `,
  }),
}

export const actions = {
  'upsert-materiality-assessment': orgAction({
    permission: 'admin.org',
    schema: upsertMaterialityAssessmentBody,
    run: async (ctx, b) => {
      const { sql, orgId } = ctx
      const stakeholders = JSON.stringify(b.stakeholders_engaged ?? [])
      if (b.id) {
        await sql`
          UPDATE materiality_assessments SET
            label = ${b.label}, kind = ${b.kind || 'gri3'}, status = ${b.status || 'draft'},
            methodology = ${b.methodology || null}, conducted_by = ${b.conducted_by || null},
            conducted_on = ${b.conducted_on || null},
            stakeholders_engaged = ${stakeholders}::jsonb,
            updated_at = now()
          WHERE id = ${b.id} AND org_id = ${orgId}
        `
        return { ok: true, id: b.id }
      }
      const rows = (await sql`
        INSERT INTO materiality_assessments (org_id, framework_id, label, kind, status, methodology, conducted_by, conducted_on, stakeholders_engaged)
        VALUES (${orgId}, ${b.framework_id || 'gri'}, ${b.label}, ${b.kind || 'gri3'}, ${b.status || 'draft'},
                ${b.methodology || null}, ${b.conducted_by || null}, ${b.conducted_on || null}, ${stakeholders}::jsonb)
        RETURNING id
      `) as Array<{ id: string }>
      return created({ ok: true, id: firstRow(rows, 'INSERT INTO materiality_assessments').id })
    },
  }),

  /**
   * Applies the threshold (default 3.0) to every assessed topic and writes
   * is_material + dma_status; returns the counts for the confirmation.
   */
  'finalize-materiality': orgAction({
    permission: 'admin.org',
    schema: finalizeMaterialityBody,
    run: async (ctx) => {
      const { sql, orgId } = ctx
      await sql`
        UPDATE material_topics SET
          is_material = (COALESCE(impact_score,0) >= COALESCE(threshold, 3.0))
                        OR (COALESCE(financial_score,0) >= COALESCE(threshold, 3.0)),
          dma_status = CASE
            WHEN (COALESCE(impact_score,0) >= COALESCE(threshold, 3.0))
              OR (COALESCE(financial_score,0) >= COALESCE(threshold, 3.0))
            THEN 'material'
            ELSE 'not_material'
          END,
          assessed_at = now()
        WHERE org_id = ${orgId}
          AND (impact_score IS NOT NULL OR financial_score IS NOT NULL)
      `
      const counts = (await sql`
        SELECT
          COUNT(*) FILTER (WHERE dma_status = 'material')::int AS material_count,
          COUNT(*) FILTER (WHERE dma_status = 'not_material')::int AS not_material_count
        FROM material_topics WHERE org_id = ${orgId}
      `) as Array<{ material_count: number; not_material_count: number }>
      await audit({
        orgId,
        userId: ctx.principal.sub,
        action: 'materiality.finalized',
        resourceType: 'materiality',
        resourceId: orgId,
        details: counts[0],
        ip: ctx.ip,
      })
      return { ok: true, ...counts[0] }
    },
  }),
}
