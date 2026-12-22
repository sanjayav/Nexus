/** Reporting periods: view `periods`, actions create-period / transition-period. */
import { AppError } from '../../http/errors.js'
import { created } from '../../http/route.js'
import { firstRow } from '../../platform/pgSql.js'
import type { Sql } from '../../platform/db.js'
import { appendChainRecord } from '../../ledger/hashChain.js'
import { syncPeriodReportingYearSafe } from '../../collection/periodYear.js'
import { createPeriodBody, transitionPeriodBody } from '../../../shared/contracts/org.js'
import { orgAction, viewQuery, VIEW } from '../kit.js'

/**
 * Keep the org's reporting_year in step with the period (server/collection/periodYear.ts).
 * The period write has already succeeded, so a failed sync is reported as the
 * stable code `reporting_year_sync_failed` (the cause stays in the server log).
 */
async function syncYear(sql: Sql, orgId: string, periodId: string, create: boolean) {
  const r = await syncPeriodReportingYearSafe(sql, orgId, periodId, { create })
  return r.reporting_year_error === undefined
    ? { reporting_year: r.reporting_year }
    : { reporting_year: r.reporting_year, reporting_year_error: 'reporting_year_sync_failed' }
}

export const views = {
  periods: orgAction({
    permission: VIEW,
    schema: viewQuery('periods', {}),
    run: async (ctx) => ctx.sql`
      SELECT id, framework_id, year, label, status, start_date, end_date, submission_deadline, data_cutoff,
             locked_at, locked_by, published_at, published_by, publish_hash, notes, created_at
      FROM reporting_periods WHERE org_id = ${ctx.orgId}
      ORDER BY year DESC
    `,
  }),
}

export const actions = {
  'create-period': orgAction({
    permission: 'admin.org',
    schema: createPeriodBody,
    run: async (ctx, b) => {
      const { sql, orgId } = ctx
      // 数据截止日 — new assignments default their due date to it; it cannot fall after the deadline.
      if (b.data_cutoff && b.submission_deadline && b.data_cutoff > b.submission_deadline) {
        throw new AppError(422, 'cutoff_after_deadline')
      }
      const rows = (await sql`
        INSERT INTO reporting_periods (org_id, framework_id, year, label, status, start_date, end_date, submission_deadline, data_cutoff, notes)
        VALUES (${orgId}, ${b.framework_id || 'gri'}, ${b.year}, ${b.label}, 'setup', ${b.start_date || null}, ${b.end_date || null},
                ${b.submission_deadline || null}, ${b.data_cutoff ?? null}, ${b.notes || null})
        ON CONFLICT (org_id, framework_id, year) DO UPDATE SET
          label = EXCLUDED.label, start_date = EXCLUDED.start_date, end_date = EXCLUDED.end_date,
          submission_deadline = EXCLUDED.submission_deadline, data_cutoff = EXCLUDED.data_cutoff, notes = EXCLUDED.notes
        RETURNING id
      `) as Array<{ id: string }>
      // Create-or-link this org's reporting_year so data entry has a year to write into.
      const { id } = firstRow(rows, 'upsert reporting_periods')
      const yearSync = await syncYear(sql, orgId, id, true)
      return created({ ok: true, id, ...yearSync })
    },
  }),

  'transition-period': orgAction({
    permission: 'admin.org',
    schema: transitionPeriodBody,
    run: async (ctx, b) => {
      const { sql, orgId, principal } = ctx
      const { id, status } = b
      const periodRows =
        (await sql`SELECT label, year FROM reporting_periods WHERE id = ${id} AND org_id = ${orgId}`) as Array<{
          label: string
          year: number
        }>
      const meta = periodRows[0] ?? { label: 'unknown', year: 0 }
      const chainMeta = { label: meta.label, year: meta.year, actor: principal.email }

      if (status === 'locked') {
        await sql`UPDATE reporting_periods SET status = 'locked', locked_at = now(), locked_by = ${principal.sub} WHERE id = ${id} AND org_id = ${orgId}`
        await appendChainRecord(sql, orgId, {
          record_type: 'period_locked',
          reference_id: id,
          event_type: 'Anchored',
          facility_name: meta.label,
          metadata: chainMeta,
        })
      } else if (status === 'published') {
        // The chain tip hash binds the published period to every assignment / status change before it.
        const { data_hash } = await appendChainRecord(sql, orgId, {
          record_type: 'period_published',
          reference_id: id,
          event_type: 'Report Generated',
          facility_name: meta.label,
          metadata: chainMeta,
        })
        await sql`UPDATE reporting_periods SET status = 'published', published_at = now(), published_by = ${principal.sub}, publish_hash = ${data_hash} WHERE id = ${id} AND org_id = ${orgId}`
      } else {
        await sql`UPDATE reporting_periods SET status = ${status} WHERE id = ${id} AND org_id = ${orgId}`
      }
      // Open states create-or-link the year; closing states only update an existing one.
      const yearSync = await syncYear(sql, orgId, id, status === 'setup' || status === 'active' || status === 'locked')
      return { ok: true, ...yearSync }
    },
  }),
}
