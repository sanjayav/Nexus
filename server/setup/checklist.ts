/**
 * The ONE tenant setup flow (api/setup-checklist.ts, admin.org): organisation
 * profile, reporting period + frameworks, role confirmation and kickoff.
 * The entity tree, invitations and assignments are edited elsewhere
 * (/api/org, /api/invitations); the checklist only reads them.
 */
import { z } from 'zod'
import type { SessionContext } from '../http/context.js'
import { httpError } from '../http/errors.js'
import { defineAction, type Registry } from '../http/registry.js'
import { tenantAuditQuery } from '../tenancy/operator.js'
import { computeSetupState, frameworkCatalogue } from './state.js'
import { syncPeriodReportingYearSafe } from '../collection/periodYear.js'
import { notify } from '../notify/notify.js'
import {
  CONSOLIDATION_METHODS,
  LISTING_VENUES,
  isAShareCode,
  isHShareCode,
  validateUscc,
} from '../../shared/org/identifiers.js'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const opt = (s: z.ZodString) =>
  s
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v?.trim() || null))

export const profileSchema = z.object({
  action: z.literal('profile'),
  name: z.string().trim().min(1).max(200),
  nameZh: opt(z.string().max(200)),
  legalName: z.string().trim().min(1).max(300),
  legalNameZh: opt(z.string().max(300)),
  uscc: opt(z.string().max(40)),
  stockCodeA: opt(z.string().max(12)),
  stockCodeH: opt(z.string().max(12)),
  listingVenue: z.enum(LISTING_VENUES).nullable().optional(),
  industry: opt(z.string().max(200)),
  consolidationMethod: z.enum(CONSOLIDATION_METHODS),
  country: opt(z.string().max(120)),
})

export const periodSchema = z.object({
  action: z.literal('period'),
  year: z.number().int().min(2015).max(2100),
  startDate: isoDate,
  endDate: isoDate,
  submissionDeadline: isoDate,
  frameworks: z.array(z.string().min(1).max(60)).min(1).max(20),
})

/** Checklist state (server/setup/state.ts) plus the frameworks this organisation may enable. */
export async function respond(ctx: SessionContext, extra: Record<string, unknown> = {}) {
  const state = await computeSetupState(ctx.db, ctx.orgId)
  if (!state) throw httpError.notFound('org_not_found')
  const available = state.licensedFrameworks ?? (await frameworkCatalogue(ctx.db))
  return { ...state, availableFrameworks: available, ...extra }
}

async function saveProfile(ctx: SessionContext, p: z.output<typeof profileSchema>) {
  const sql = ctx.db
  const orgId = ctx.orgId
  const fieldErrors: Record<string, string> = {}
  let uscc: string | null = p.uscc ?? null
  if (uscc) {
    const v = validateUscc(uscc)
    if (!v.ok) fieldErrors.uscc = v.error
    else uscc = v.value
  }
  if (p.stockCodeA && !isAShareCode(p.stockCodeA)) fieldErrors.stockCodeA = 'format'
  if (p.stockCodeH && !isHShareCode(p.stockCodeH)) fieldErrors.stockCodeH = 'format'
  if (Object.keys(fieldErrors).length)
    throw httpError.unprocessable('invalid_fields', { details: { fields: fieldErrors } })
  if (uscc) {
    const dup = (await sql`SELECT 1 FROM organisations WHERE uscc = ${uscc} AND id <> ${orgId}`) as unknown[]
    if (dup.length) throw httpError.conflict('uscc_taken', { details: { fields: { uscc: 'taken' } } })
  }
  await sql.transaction([
    sql`
      UPDATE organisations SET
        name = ${p.name}, name_zh = ${p.nameZh ?? null}, legal_name = ${p.legalName}, legal_name_zh = ${p.legalNameZh ?? null},
        uscc = ${uscc}, stock_code_a = ${p.stockCodeA ?? null}, stock_code_h = ${p.stockCodeH ?? null},
        listing_venue = ${p.listingVenue ?? null}, industry = ${p.industry ?? null},
        consolidation_method = ${p.consolidationMethod}, country = COALESCE(${p.country ?? null}, country)
      WHERE id = ${orgId}
    `,
    sql`
      UPDATE org_settings SET listing_venues = ${p.listingVenue && p.listingVenue !== 'unlisted' ? [p.listingVenue] : null}::text[], updated_at = now()
      WHERE org_id = ${orgId}
    `,
    tenantAuditQuery(sql, {
      orgId,
      userId: ctx.principal.sub,
      action: 'setup.profile',
      resourceType: 'organisation',
      resourceId: orgId,
      details: { uscc, consolidation: p.consolidationMethod },
      req: ctx.req,
    }),
  ])
  return respond(ctx)
}

async function savePeriod(ctx: SessionContext, p: z.output<typeof periodSchema>) {
  const sql = ctx.db
  const orgId = ctx.orgId
  if (!(p.startDate < p.endDate))
    throw httpError.unprocessable('invalid_fields', { details: { fields: { endDate: 'order' } } })
  if (p.submissionDeadline < p.startDate)
    throw httpError.unprocessable('invalid_fields', { details: { fields: { submissionDeadline: 'order' } } })
  const state = await computeSetupState(sql, orgId)
  if (!state) throw httpError.notFound('org_not_found')
  if (state.kickoffAt) throw httpError.conflict('already_started')
  const allowed = new Set(state.licensedFrameworks ?? (await frameworkCatalogue(sql)))
  const chosen = [...new Set(p.frameworks)]
  const unlicensed = chosen.filter((f) => !allowed.has(f))
  if (unlicensed.length) throw httpError.forbidden('framework_not_licensed', { details: { frameworks: unlicensed } })

  const label = String(p.year)
  await sql.transaction([
    sql`
      INSERT INTO org_framework_enablement (org_id, framework_id, enabled, enabled_by)
      SELECT ${orgId}::uuid, f, true, ${ctx.principal.sub}::uuid FROM unnest(${chosen}::text[]) AS f
      ON CONFLICT (org_id, framework_id) DO UPDATE SET enabled = true, enabled_at = now(), enabled_by = EXCLUDED.enabled_by
    `,
    sql`UPDATE org_framework_enablement SET enabled = false WHERE org_id = ${orgId} AND NOT (framework_id = ANY(${chosen}::text[]))`,
    // Not-yet-started periods of other frameworks / years would otherwise linger as "the" open period.
    sql`UPDATE reporting_periods SET status = 'archived' WHERE org_id = ${orgId} AND status = 'setup'
          AND (year <> ${p.year} OR NOT (framework_id = ANY(${chosen}::text[])))`,
    sql`
      INSERT INTO reporting_periods (org_id, framework_id, year, label, status, start_date, end_date, submission_deadline)
      SELECT ${orgId}::uuid, f, ${p.year}, ${label}, 'setup', ${p.startDate}::date, ${p.endDate}::date, ${p.submissionDeadline}::date
      FROM unnest(${chosen}::text[]) AS f
      ON CONFLICT (org_id, framework_id, year) DO UPDATE SET
        start_date = EXCLUDED.start_date, end_date = EXCLUDED.end_date, submission_deadline = EXCLUDED.submission_deadline,
        status = CASE WHEN reporting_periods.status = 'archived' THEN 'setup' ELSE reporting_periods.status END
    `,
    tenantAuditQuery(sql, {
      orgId,
      userId: ctx.principal.sub,
      action: 'setup.period',
      resourceType: 'organisation',
      resourceId: orgId,
      details: { year: p.year, frameworks: chosen, deadline: p.submissionDeadline },
      req: ctx.req,
    }),
  ])
  const periods =
    (await sql`SELECT id FROM reporting_periods WHERE org_id = ${orgId} AND year = ${p.year} AND framework_id = ANY(${chosen}::text[])`) as Array<{
      id: string
    }>
  for (const row of periods) await syncPeriodReportingYearSafe(sql, orgId, row.id, { create: true })
  return respond(ctx)
}

async function confirmRoles(ctx: SessionContext) {
  const sql = ctx.db
  const orgId = ctx.orgId
  await sql.transaction([
    sql`
      INSERT INTO org_setup_state (org_id, roles_confirmed_at, roles_confirmed_by, updated_at)
      VALUES (${orgId}, now(), ${ctx.principal.sub}, now())
      ON CONFLICT (org_id) DO UPDATE SET roles_confirmed_at = now(), roles_confirmed_by = EXCLUDED.roles_confirmed_by, updated_at = now()
    `,
    tenantAuditQuery(sql, {
      orgId,
      userId: ctx.principal.sub,
      action: 'setup.roles_confirmed',
      resourceType: 'organisation',
      resourceId: orgId,
      req: ctx.req,
    }),
  ])
  return respond(ctx)
}

async function kickoff(ctx: SessionContext) {
  const sql = ctx.db
  const orgId = ctx.orgId
  const state = await computeSetupState(sql, orgId)
  if (!state) throw httpError.notFound('org_not_found')
  if (state.kickoffAt) throw httpError.conflict('already_started')
  if (!state.readyForKickoff || state.year == null) {
    throw httpError.conflict('gates', {
      details: {
        missing: state.steps
          .filter((s) => s.key !== 'kickoff' && !s.done)
          .map((s) => ({ key: s.key, missing: s.missing })),
      },
    })
  }
  const year = state.year
  const periods = (await sql`
    SELECT id, framework_id FROM reporting_periods WHERE org_id = ${orgId} AND year = ${year} AND status = 'setup'
  `) as Array<{ id: string; framework_id: string }>
  await sql.transaction([
    sql`UPDATE reporting_periods SET status = 'active' WHERE org_id = ${orgId} AND year = ${year} AND status = 'setup'`,
    // Assignments made during setup (before any period was open) join their framework's period.
    sql`
      UPDATE question_assignments qa SET period_id = rp.id
      FROM reporting_periods rp
      WHERE qa.org_id = ${orgId} AND qa.period_id IS NULL
        AND rp.org_id = ${orgId} AND rp.year = ${year} AND rp.framework_id = qa.framework_id
    `,
    sql`
      INSERT INTO org_setup_state (org_id, kickoff_at, kickoff_by, kickoff_year, updated_at)
      VALUES (${orgId}, now(), ${ctx.principal.sub}, ${year}, now())
      ON CONFLICT (org_id) DO UPDATE SET kickoff_at = now(), kickoff_by = EXCLUDED.kickoff_by, kickoff_year = EXCLUDED.kickoff_year, updated_at = now()
    `,
    tenantAuditQuery(sql, {
      orgId,
      userId: ctx.principal.sub,
      action: 'setup.kickoff',
      resourceType: 'organisation',
      resourceId: orgId,
      details: { year, periods: periods.map((p) => p.id) },
      req: ctx.req,
    }),
  ])
  for (const p of periods) await syncPeriodReportingYearSafe(sql, orgId, p.id, { create: true })

  // One to-do summary per contributor: how many items, earliest deadline.
  const recipients = (await sql`
    SELECT lower(qa.assignee_email) AS email, max(qa.assignee_user_id::text) AS user_id,
           count(*)::int AS n, min(qa.due_date)::text AS due
    FROM question_assignments qa JOIN reporting_periods rp ON rp.id = qa.period_id
    WHERE qa.org_id = ${orgId} AND rp.year = ${year} AND qa.assignee_email <> ''
    GROUP BY lower(qa.assignee_email)
  `) as Array<{ email: string; user_id: string | null; n: number; due: string | null }>
  for (const r of recipients) {
    await notify({
      orgId,
      userId: r.user_id,
      toEmail: r.email,
      kind: 'setup_kickoff',
      subject: `Data collection for ${year} has started`,
      body: `You have ${r.n} indicators to complete.`,
      message: { key: 'notify.kickoff', params: { year, count: r.n, due: r.due ?? '$t:common.tbd' } },
      route: '/my-tasks',
    }).catch((err) => {
      // eslint-disable-next-line no-console
      console.error('[setup-checklist] kickoff notify failed', err instanceof Error ? err.message : err)
    })
  }
  return respond(ctx, { notified: recipients.length })
}

const bare = <T extends string>(action: T) => z.object({ action: z.literal(action) })

export const setupActions = {
  profile: defineAction({ permission: 'admin.org', schema: profileSchema, run: saveProfile }),
  period: defineAction({ permission: 'admin.org', schema: periodSchema, run: savePeriod }),
  'confirm-roles': defineAction({
    permission: 'admin.org',
    schema: bare('confirm-roles'),
    run: (ctx: SessionContext) => confirmRoles(ctx),
  }),
  kickoff: defineAction({
    permission: 'admin.org',
    schema: bare('kickoff'),
    run: (ctx: SessionContext) => kickoff(ctx),
  }),
} satisfies Registry<SessionContext>
