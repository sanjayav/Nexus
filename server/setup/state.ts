/**
 * The tenant setup checklist — computed from data, never from clicks (except
 * the one explicit confirmation, "roles reviewed"). Used by
 * /api/setup-checklist (the admin's /setup page and home card) and by the
 * platform console (setup progress per tenant).
 *
 * Steps, in order: profile → entities → period (+ frameworks) → roles →
 * invite → assign → kickoff. Kickoff is allowed only when the six before it
 * are done; the server re-checks every gate when kickoff is requested.
 */
import type { Sql } from '../platform/db.js'
import { validateUscc } from '../../shared/org/identifiers.js'

export const SETUP_STEPS = ['profile', 'entities', 'period', 'roles', 'invite', 'assign', 'kickoff'] as const
export type SetupStepKey = (typeof SETUP_STEPS)[number]

export interface SetupStep {
  key: SetupStepKey
  done: boolean
  /** Machine-readable reasons the step is not done (rendered by the SPA). */
  missing: string[]
  counts?: Record<string, number>
}

export interface SetupState {
  orgId: string
  market: 'cn' | 'global'
  steps: SetupStep[]
  completed: number
  total: number
  /** Every step before kickoff is done. */
  readyForKickoff: boolean
  kickoffAt: string | null
  kickoffYear: number | null
  /** The reporting year being set up (the open period's year), if any. */
  year: number | null
  profile: {
    name: string
    nameZh: string | null
    legalName: string | null
    legalNameZh: string | null
    uscc: string | null
    stockCodeA: string | null
    stockCodeH: string | null
    listingVenue: string | null
    industry: string | null
    consolidationMethod: string | null
    country: string | null
  }
  licensedFrameworks: string[] | null
  enabledFrameworks: string[]
  periods: Array<{
    id: string
    frameworkId: string
    year: number
    label: string
    status: string
    startDate: string | null
    endDate: string | null
    submissionDeadline: string | null
  }>
}

export async function computeSetupState(sql: Sql, orgId: string): Promise<SetupState | null> {
  const orgRows = (await sql`
    SELECT o.name, o.name_zh, o.legal_name, o.legal_name_zh, o.uscc, o.stock_code_a, o.stock_code_h, o.listing_venue,
           o.industry, o.consolidation_method, o.country, o.licensed_frameworks,
           s.market, st.roles_confirmed_at, st.kickoff_at, st.kickoff_year
    FROM organisations o
    LEFT JOIN org_settings s ON s.org_id = o.id
    LEFT JOIN org_setup_state st ON st.org_id = o.id
    WHERE o.id = ${orgId}
  `) as Array<Record<string, unknown>>
  const o = orgRows[0]
  if (!o) return null
  const market: 'cn' | 'global' = o.market === 'cn' ? 'cn' : 'global'

  const [entities, frameworks, periods, invites, assigns] = await Promise.all([
    sql`SELECT count(*)::int AS total, count(*) FILTER (WHERE parent_id IS NULL)::int AS roots,
               count(*) FILTER (WHERE parent_id IS NOT NULL)::int AS units
        FROM org_entities WHERE org_id = ${orgId}` as unknown as Promise<
      Array<{ total: number; roots: number; units: number }>
    >,
    sql`SELECT framework_id FROM org_framework_enablement WHERE org_id = ${orgId} AND enabled = true ORDER BY enabled_at` as unknown as Promise<
      Array<{ framework_id: string }>
    >,
    sql`SELECT id, framework_id, year, label, status,
               start_date::text AS start_date, end_date::text AS end_date, submission_deadline::text AS submission_deadline
        FROM reporting_periods WHERE org_id = ${orgId} AND status IN ('setup', 'active')
        ORDER BY year DESC, framework_id` as unknown as Promise<
      Array<{
        id: string
        framework_id: string
        year: number
        label: string
        status: string
        start_date: string | null
        end_date: string | null
        submission_deadline: string | null
      }>
    >,
    sql`SELECT count(*) FILTER (WHERE status = 'pending' AND expires_at > now())::int AS pending,
               count(*) FILTER (WHERE status = 'accepted')::int AS accepted
        FROM invitations WHERE org_id = ${orgId} AND kind = 'member'` as unknown as Promise<
      Array<{ pending: number; accepted: number }>
    >,
    sql`SELECT count(*)::int AS total,
               count(*) FILTER (WHERE due_date IS NULL OR assignee_email IS NULL OR assignee_email = '' OR entity_id IS NULL)::int AS incomplete
        FROM question_assignments qa
        WHERE qa.org_id = ${orgId}
          AND (qa.period_id IS NULL OR qa.period_id IN (SELECT id FROM reporting_periods WHERE org_id = ${orgId} AND status IN ('setup', 'active')))` as unknown as Promise<
      Array<{ total: number; incomplete: number }>
    >,
  ])

  const enabled = frameworks.map((f) => f.framework_id)
  const year = periods[0]?.year ?? null
  const yearPeriods = periods.filter((p) => p.year === year)

  const profileMissing: string[] = []
  if (!String(o.legal_name ?? o.name ?? '').trim()) profileMissing.push('legal_name')
  if (!o.consolidation_method) profileMissing.push('consolidation_method')
  if (market === 'cn') {
    if (!o.uscc || !validateUscc(String(o.uscc)).ok) profileMissing.push('uscc')
    if (!String(o.legal_name_zh ?? '').trim()) profileMissing.push('legal_name_zh')
  }

  const e = entities[0] ?? { total: 0, roots: 0, units: 0 }
  const entMissing: string[] = []
  if (e.roots === 0) entMissing.push('group')
  if (e.units === 0) entMissing.push('units')

  const periodMissing: string[] = []
  if (enabled.length === 0) periodMissing.push('frameworks')
  if (yearPeriods.length === 0) periodMissing.push('period')
  else if (yearPeriods.some((p) => !p.submission_deadline)) periodMissing.push('deadline')

  const inv = invites[0] ?? { pending: 0, accepted: 0 }
  const a = assigns[0] ?? { total: 0, incomplete: 0 }
  const assignMissing: string[] = []
  if (a.total === 0) assignMissing.push('none')
  if (a.incomplete > 0) assignMissing.push('incomplete')

  const steps: SetupStep[] = [
    { key: 'profile', done: profileMissing.length === 0, missing: profileMissing },
    {
      key: 'entities',
      done: entMissing.length === 0,
      missing: entMissing,
      counts: { entities: e.total, units: e.units },
    },
    {
      key: 'period',
      done: periodMissing.length === 0,
      missing: periodMissing,
      counts: { frameworks: enabled.length, periods: yearPeriods.length },
    },
    { key: 'roles', done: Boolean(o.roles_confirmed_at), missing: o.roles_confirmed_at ? [] : ['confirm'] },
    {
      key: 'invite',
      done: inv.pending + inv.accepted > 0,
      missing: inv.pending + inv.accepted > 0 ? [] : ['none'],
      counts: inv,
    },
    { key: 'assign', done: assignMissing.length === 0, missing: assignMissing, counts: a },
    { key: 'kickoff', done: Boolean(o.kickoff_at), missing: o.kickoff_at ? [] : ['not_started'] },
  ]
  const before = steps.filter((s) => s.key !== 'kickoff')
  return {
    orgId,
    market,
    steps,
    completed: steps.filter((s) => s.done).length,
    total: steps.length,
    readyForKickoff: before.every((s) => s.done),
    kickoffAt: o.kickoff_at ? new Date(o.kickoff_at as string).toISOString() : null,
    kickoffYear: (o.kickoff_year as number | null) ?? null,
    year,
    profile: {
      name: String(o.name ?? ''),
      nameZh: (o.name_zh as string | null) ?? null,
      legalName: (o.legal_name as string | null) ?? null,
      legalNameZh: (o.legal_name_zh as string | null) ?? null,
      uscc: (o.uscc as string | null) ?? null,
      stockCodeA: (o.stock_code_a as string | null) ?? null,
      stockCodeH: (o.stock_code_h as string | null) ?? null,
      listingVenue: (o.listing_venue as string | null) ?? null,
      industry: (o.industry as string | null) ?? null,
      consolidationMethod: (o.consolidation_method as string | null) ?? null,
      country: (o.country as string | null) ?? null,
    },
    licensedFrameworks: (o.licensed_frameworks as string[] | null) ?? null,
    enabledFrameworks: enabled,
    periods: periods.map((p) => ({
      id: p.id,
      frameworkId: p.framework_id,
      year: p.year,
      label: p.label,
      status: p.status,
      startDate: p.start_date,
      endDate: p.end_date,
      submissionDeadline: p.submission_deadline,
    })),
  }
}

/** Frameworks this org may enable: its licence, or every catalogue framework when unlicensed (NULL). */
export async function frameworkCatalogue(sql: Sql): Promise<string[]> {
  const rows =
    (await sql`SELECT DISTINCT framework_id FROM questionnaire_item WHERE framework_id IS NOT NULL ORDER BY framework_id`) as Array<{
      framework_id: string
    }>
  return rows.map((r) => r.framework_id)
}
