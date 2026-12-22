/** Climate targets (SBTi etc.): view `targets`, actions upsert-target / remove-target. */
import { created } from '../../http/route.js'
import { firstRow } from '../../platform/pgSql.js'
import { removeTargetBody, upsertTargetBody } from '../../../shared/contracts/org.js'
import { orgAction, viewQuery, VIEW } from '../kit.js'

export const views = {
  targets: orgAction({
    permission: VIEW,
    schema: viewQuery('targets', {}),
    run: async (ctx) => ctx.sql`
      SELECT id, framework_id, kind, label, scope_coverage,
             baseline_year, baseline_value, baseline_unit,
             target_year, target_reduction_pct, status, validated_by, notes,
             created_at, updated_at
      FROM org_targets WHERE org_id = ${ctx.orgId}
      ORDER BY target_year ASC
    `,
  }),
}

export const actions = {
  'upsert-target': orgAction({
    permission: 'admin.org',
    schema: upsertTargetBody,
    run: async (ctx, b) => {
      const { sql, orgId } = ctx
      if (b.id) {
        await sql`
          UPDATE org_targets SET
            label = ${b.label}, scope_coverage = ${b.scope_coverage || ''},
            baseline_year = ${b.baseline_year}, baseline_value = ${b.baseline_value}, baseline_unit = ${b.baseline_unit || 'tCO2e'},
            target_year = ${b.target_year}, target_reduction_pct = ${b.target_reduction_pct},
            status = ${b.status || 'committed'}, validated_by = ${b.validated_by || null}, notes = ${b.notes || null},
            updated_at = now()
          WHERE id = ${b.id} AND org_id = ${orgId}
        `
        return { ok: true, id: b.id }
      }
      const rows = (await sql`
        INSERT INTO org_targets (org_id, framework_id, kind, label, scope_coverage, baseline_year, baseline_value, baseline_unit,
                                 target_year, target_reduction_pct, status, validated_by, notes)
        VALUES (${orgId}, ${b.framework_id || 'gri'}, ${b.kind}, ${b.label}, ${b.scope_coverage || ''}, ${b.baseline_year},
                ${b.baseline_value}, ${b.baseline_unit || 'tCO2e'}, ${b.target_year}, ${b.target_reduction_pct},
                ${b.status || 'committed'}, ${b.validated_by || null}, ${b.notes || null})
        RETURNING id
      `) as Array<{ id: string }>
      return created({ ok: true, id: firstRow(rows, 'INSERT INTO org_targets').id })
    },
  }),

  'remove-target': orgAction({
    permission: 'admin.org',
    schema: removeTargetBody,
    run: async (ctx, b) => {
      await ctx.sql`DELETE FROM org_targets WHERE id = ${b.id} AND org_id = ${ctx.orgId}`
      return { ok: true }
    },
  }),
}
