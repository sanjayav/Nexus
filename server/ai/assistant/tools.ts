/**
 * The assistant's tools: read-only views of the organisation's data.
 *
 * Every tool wraps a function an existing endpoint already uses, takes the
 * request context (never an organisation id from the model) and declares the
 * permission of the endpoint it mirrors:
 *
 *   get_overview             GET /api/dashboard                dashboard.view
 *   list_my_work             /api/workflow assignments (mine)  member, caller's own items
 *   list_assignments         /api/workflow assignments         member, caller's collection scope
 *   get_assignment           /api/workflow assignment views    member + visibleAssignment
 *   list_approved_values     /api/workflow approved-values     reports.view
 *   list_disclosures         /api/workflow tree                member (+ caller-visible status)
 *   list_anomalies           /api/org anomaly-scan             analytics.view, caller's scope
 *   list_evidence            /api/workflow evidence            member + visibleAssignment (metadata only)
 *   search_emission_factors  GET /api/emission-factors         member (global library + own factors)
 *   list_audit_entries       GET /api/audit                    audit.view (no IP, no e-mail: also redacted inside `details`)
 *   list_reports             GET /api/reports?view=list        reports.view, per-report visibility
 *
 * The model gets JSON, never SQL and never a way to write. Each returned item
 * carries a `cite` key registered with the run, so an answer can point at the
 * exact record; free text typed by users (comments, file names, titles) is
 * wrapped as untrusted. Results are capped in count and in size.
 */
import { z, type ZodType } from 'zod'
import type { SessionContext } from '../../http/context.js'
import { satisfies, type PermissionRule } from '../../http/registry.js'
import { t, type Locale } from '../../i18n/messages.js'
import type { AiAction, AiCitation, AiToolName } from '../../../shared/contracts/ai.js'
import type { LlmTool } from '../providers/types.js'
import { untrusted } from '../prompts.js'
import { assignmentEvidence, itemHistory, latestReportingYear } from '../repo.js'
import { loadOverview } from '../../dashboard/overview.js'
import { listAssignments } from '../../collection/collection.js'
import { visibleAssignment } from '../../workflow/access.js'
import { listApprovalsForAssignment, listApprovedValues } from '../../collection/approvedValues.js'
import { periodsOfYear } from '../../reports/sources.js'
import { reportViews } from '../../reports/views.js'
import { listEmissionFactors } from '../../data/repo.js'
import { listAuditEntries } from '../../audit/repo.js'
import { views as anomalyViews } from '../../org/actions/anomalies.js'
import { toDecimalString } from '../../../shared/reports/format.js'

/** Characters of JSON one tool result may hand to the model. */
export const TOOL_RESULT_MAX_CHARS = 24_000

/** What a tool can register with the run while it builds its result. */
export interface ToolRun {
  ctx: SessionContext
  locale: Locale
  /** Register a citable source; returns its key (`c3`). The same record gets the same key. */
  cite(source: Omit<AiCitation, 'key'>): string
  /** Register a deep link the model may propose; returns its id (`a2`). */
  link(action: Omit<AiAction, 'id'>): string
}

export interface ToolOutput {
  /**
   * JSON-serialisable payload for the model. Its typed fields are also the
   * facts an answer may state (server/ai/numerals.ts collectFacts): numbers
   * and numeric strings as values, ISO dates as dates, a few prose fields as
   * text. Identifiers, links and every other string are never figures.
   */
  data: Record<string, unknown>
  /** More facts in the same form, for figures the payload only carries inside a string. */
  facts?: unknown
  /** Items found, for the step summary shown to the user. */
  count: number
}

export interface AssistantTool<S extends ZodType = ZodType> {
  name: AiToolName
  description: string
  input: S
  permission: PermissionRule
  run(run: ToolRun, input: z.output<S>): Promise<ToolOutput>
}

function tool<S extends ZodType>(def: AssistantTool<S>): AssistantTool {
  return def
}

const limitOf = (max: number) => z.number().int().min(1).max(max).optional()
const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : typeof v === 'string' ? v : null)
const dateOnly = (v: unknown): string | null => iso(v)?.slice(0, 10) ?? null
/** A database text / numeric column as a string ('' for null). */
const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
/** Case-insensitive substring test; an absent needle matches everything. */
const contains = (hay: unknown, needle: string | undefined) =>
  !needle || str(hay).toLowerCase().includes(needle.toLowerCase())

type AssignmentView = Awaited<ReturnType<typeof listAssignments>>[number]

function entryHref(a: { id: string; question_id?: unknown }): string {
  const q = typeof a.question_id === 'string' ? a.question_id : null
  return q ? `/data/entry/${encodeURIComponent(q)}?assignment=${encodeURIComponent(a.id)}` : '/my-tasks'
}

function titleOf(a: Record<string, unknown>, locale: Locale): string {
  const zh = typeof a.line_item_zh === 'string' ? a.line_item_zh : ''
  return locale === 'zh' && zh ? zh : str(a.line_item)
}

async function entityNames(run: ToolRun): Promise<Map<string, string>> {
  const rows = (await run.ctx.sql`SELECT id, name FROM org_entities WHERE org_id = ${run.ctx.orgId}`) as Array<{
    id: string
    name: string
  }>
  return new Map(rows.map((r) => [r.id, r.name]))
}

function assignmentItem(run: ToolRun, a: AssignmentView, entities: Map<string, string>) {
  const row = a as AssignmentView & Record<string, unknown>
  const code = str(row.gri_code)
  const title = titleOf(row, run.locale)
  const entity = typeof row.entity_id === 'string' ? (entities.get(row.entity_id) ?? null) : null
  const value = toDecimalString(row.value)
  const cite = run.cite({
    kind: 'assignment',
    id: a.id,
    label: `${code} ${title}${entity ? ` (${entity})` : ''}`,
    href: entryHref(row),
    value,
    unit: (row.unit as string | null) ?? null,
    entity,
    code,
  })
  const status = row.status
  return {
    cite,
    assignment_id: a.id,
    code,
    disclosure: title,
    org_unit: entity,
    status,
    status_label: t(run.locale, `ai.status.${status}`),
    value,
    value_unit: (row.unit as string | null) ?? null,
    due_date: dateOnly(row.due_date),
    overdue: row.is_overdue === true,
    assignee: (row.assignee_name as string | null) ?? null,
    reviewer: (row.reviewer_name as string | null) ?? null,
    approver: (row.approver_name as string | null) ?? null,
    evidence_files: Array.isArray(row.evidence_ids) ? row.evidence_ids.length : 0,
    you_can: [a.can_edit && 'edit', a.can_review && 'review', a.can_approve && 'approve'].filter(Boolean),
    open: run.link({
      label: t(run.locale, 'ai.action.assignment', { code }),
      href: entryHref(row),
      kind: a.can_edit ? 'enter_data' : 'open',
    }),
  }
}

function statusCounts(rows: AssignmentView[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const r of rows) out[r.status] = (out[r.status] ?? 0) + 1
  return out
}

const EMAIL_ADDRESS = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g
const IPV4_ADDRESS = /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.])/g
// Two or more groups with a "::" or seven colons: enough to catch addresses, not times ("08:15:00").
const IPV6_ADDRESS =
  /(?<![0-9A-Fa-f:])(?:(?:[0-9A-Fa-f]{1,4}:){7}[0-9A-Fa-f]{1,4}|(?:[0-9A-Fa-f]{1,4}:){1,6}:(?:[0-9A-Fa-f]{1,4}:){0,5}[0-9A-Fa-f]{1,4}|::(?:[0-9A-Fa-f]{1,4}:){1,6}[0-9A-Fa-f]{1,4})(?![0-9A-Fa-f:])/g
/** Keys of an audit `details` object whose value is an address by definition. */
const ADDRESS_KEY = /e-?mail|(?:^|_)ip(?:_|$)|ip_?address|remote_?addr|user_?agent/i

function redactText(s: string): string {
  return s
    .replace(EMAIL_ADDRESS, '[email removed]')
    .replace(IPV4_ADDRESS, '[ip removed]')
    .replace(IPV6_ADDRESS, '[ip removed]')
}

/**
 * An audit entry's `details` without e-mail and IP addresses: fields that
 * hold one by name are dropped, and addresses inside any other string
 * (keys included) are replaced. The model never needs either to say who did
 * what: the actor's display name is a separate field.
 */
export function redactAuditDetails(value: unknown): unknown {
  if (typeof value === 'string') return redactText(value)
  if (Array.isArray(value)) return value.map(redactAuditDetails)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([k]) => !ADDRESS_KEY.test(k))
        .map(([k, v]) => [redactText(k), redactAuditDetails(v)]),
    )
  }
  return value
}

const ASSIGNMENT_STATUSES = ['not_started', 'in_progress', 'submitted', 'reviewed', 'approved', 'rejected'] as const

export const ASSISTANT_TOOLS: AssistantTool[] = [
  tool({
    name: 'get_overview',
    description:
      "The organisation's emissions overview for the current calendar year: total and Scope 1/2/3 emissions (tCO2e), change against the previous year, intensity, number of active facilities, and the facilities with the highest emissions. Use for questions about overall emissions or which sites emit most.",
    input: z.object({}),
    permission: 'dashboard.view',
    run: async (run) => {
      const year = new Date().getFullYear()
      const o = await loadOverview({ sql: run.ctx.sql, db: run.ctx.db, orgId: run.ctx.orgId, canViewAudit: false })
      const metric = (id: string, label: string, value: number, unit: string | null) => ({
        cite: run.cite({ kind: 'metric', id, label, href: '/analytics', value: String(value), unit, year }),
        metric: label,
        value,
        unit,
      })
      const L = run.locale
      const kpis = [
        metric('total_emissions', t(L, 'ai.metric.total_emissions', { year }), o.kpi.totalEmissions, 'tCO2e'),
        metric('scope1', t(L, 'ai.metric.scope', { scope: 1, year }), o.kpi.scope1, 'tCO2e'),
        metric('scope2', t(L, 'ai.metric.scope', { scope: 2, year }), o.kpi.scope2, 'tCO2e'),
        metric('scope3', t(L, 'ai.metric.scope', { scope: 3, year }), o.kpi.scope3, 'tCO2e'),
        metric('yoy_change', t(L, 'ai.metric.yoy_change', { year: year - 1 }), o.kpi.yoyChange, '%'),
        metric('intensity', t(L, 'ai.metric.intensity', { year }), o.kpi.intensity, null),
        metric('facility_count', t(L, 'ai.metric.facility_count'), o.kpi.facilityCount, null),
        metric('verified', t(L, 'ai.metric.verified'), o.kpi.dataPointsVerified, null),
      ]
      const facilities = [...o.facilityPerformance]
        .sort((a, b) => b.total - a.total)
        .slice(0, 10)
        .map((f) => ({
          cite: run.cite({
            kind: 'metric',
            id: `facility:${f.name}`,
            label: t(L, 'ai.metric.facility_total', { name: f.name, year }),
            href: '/analytics',
            value: String(f.total),
            unit: 'tCO2e',
            year,
            entity: f.name,
          }),
          facility: untrusted(f.name, 200),
          total_tco2e: f.total,
          scope1_tco2e: f.scope1,
          scope2_tco2e: f.scope2,
          scope3_tco2e: f.scope3,
          change_vs_previous_year_pct: f.yoyChange,
        }))
      const empty = o.kpi.totalEmissions === 0 && facilities.length === 0
      return {
        data: {
          year,
          ...(empty ? { note: 'No activity data has been recorded for this year yet.' } : {}),
          kpis,
          top_facilities: facilities,
          open_analytics: run.link({ label: t(L, 'ai.action.analytics'), href: '/analytics', kind: 'open' }),
        },
        count: empty ? 0 : kpis.length + facilities.length,
      }
    },
  }),

  tool({
    name: 'list_my_work',
    description:
      "The signed-in person's own assignments (disclosures they must fill in), overdue first, with status, due date and value. Use for 'what do I need to do', 'what is overdue for me'.",
    input: z.object({ limit: limitOf(40) }),
    permission: 'member',
    run: async (run, input) => {
      const [rows, entities] = await Promise.all([listAssignments(run.ctx, { mine: true }), entityNames(run)])
      const open = rows.filter((r) => r.status !== 'approved')
      return {
        data: {
          total: rows.length,
          by_status: statusCounts(rows),
          overdue: rows.filter((r) => (r as Record<string, unknown>).is_overdue === true).length,
          items: open.slice(0, input.limit ?? 25).map((r) => assignmentItem(run, r, entities)),
          open_my_tasks: run.link({ label: t(run.locale, 'ai.action.my_tasks'), href: '/my-tasks', kind: 'open' }),
        },
        count: rows.length,
      }
    },
  }),

  tool({
    name: 'list_assignments',
    description:
      'Assignments across the organisation that the signed-in person may see (their units, or everything for organisation-wide roles). Filter by status, overdue, framework, or text in the code / disclosure name. Returns counts per status and the matching items. Use for progress, what is waiting for review or approval, who is late.',
    input: z.object({
      status: z.enum(ASSIGNMENT_STATUSES).optional(),
      overdue_only: z.boolean().optional(),
      framework_id: z.string().max(40).optional(),
      search: z.string().max(120).optional(),
      limit: limitOf(40),
    }),
    permission: 'member',
    run: async (run, input) => {
      const [all, entities] = await Promise.all([
        listAssignments(run.ctx, { overdueOnly: input.overdue_only }),
        entityNames(run),
      ])
      const rows = all.filter((r) => {
        const row = r as Record<string, unknown>
        if (input.status && r.status !== input.status) return false
        if (input.framework_id && row.framework_id !== input.framework_id) return false
        if (!['gri_code', 'line_item', 'line_item_zh', 'assignee_name'].some((k) => contains(row[k], input.search)))
          return false
        return true
      })
      const L = run.locale
      return {
        data: {
          total_visible: all.length,
          matching: rows.length,
          by_status: statusCounts(rows),
          items: rows.slice(0, input.limit ?? 25).map((r) => assignmentItem(run, r, entities)),
          open_review_queue: run.link({
            label: t(L, 'ai.action.review_queue'),
            href: '/workflow/review',
            kind: 'review',
          }),
          open_approval_queue: run.link({
            label: t(L, 'ai.action.approval_queue'),
            href: '/workflow/approval',
            kind: 'review',
          }),
        },
        count: rows.length,
      }
    },
  }),

  tool({
    name: 'get_assignment',
    description:
      'One assignment in detail: value, status, people, the contributor comment, prior-year values of the same disclosure, evidence count and approval history. Needs the assignment_id from another tool or from the page context.',
    input: z.object({ assignment_id: z.guid() }),
    permission: 'member',
    run: async (run, input) => {
      const row = await visibleAssignment(run.ctx.sql, run.ctx.principal, input.assignment_id)
      if (!row) return { data: { note: 'No such assignment is visible to this person.' }, count: 0 }
      const r = row as Record<string, unknown> & { id: string }
      const [history, approvals, entities] = await Promise.all([
        typeof r.question_id === 'string' ? itemHistory(run.ctx.sql, r.question_id) : Promise.resolve([]),
        listApprovalsForAssignment(run.ctx.sql, run.ctx.orgId, r.id),
        entityNames(run),
      ])
      const code = str(r.gri_code)
      const title = titleOf(r, run.locale)
      const entity = typeof r.entity_id === 'string' ? (entities.get(r.entity_id) ?? null) : null
      const value = toDecimalString(r.value)
      const status = str(r.status)
      const cite = run.cite({
        kind: 'assignment',
        id: r.id,
        label: `${code} ${title}${entity ? ` (${entity})` : ''}`,
        href: entryHref(r),
        value,
        unit: (r.unit as string | null) ?? null,
        entity,
        code,
      })
      return {
        data: {
          cite,
          assignment_id: r.id,
          code,
          disclosure: title,
          framework: r.framework_id,
          org_unit: entity,
          status,
          status_label: t(run.locale, `ai.status.${status}`),
          response_type: r.response_type ?? 'numeric',
          value,
          value_unit: r.unit ?? null,
          narrative:
            typeof r.narrative_body === 'string' && r.narrative_body ? untrusted(r.narrative_body, 3000) : null,
          contributor_comment: typeof r.comment === 'string' && r.comment ? untrusted(r.comment, 1500) : null,
          entry_mode: r.used_mode ?? null,
          due_date: dateOnly(r.due_date),
          overdue: r.is_overdue === true,
          assignee: r.assignee_name ?? null,
          reviewer: r.reviewer_name ?? null,
          approver: r.approver_name ?? null,
          submitted_at: iso(r.submitted_at),
          evidence_files: Array.isArray(r.evidence_ids) ? r.evidence_ids.length : 0,
          prior_years: history.map((h) => ({
            cite: run.cite({
              kind: 'history',
              id: `${str(r.question_id)}:${h.year}`,
              label: `${code} ${title}, ${h.year}`,
              href: entryHref(r),
              value: String(h.value),
              unit: (r.unit as string | null) ?? null,
              year: h.year,
              code,
            }),
            year: h.year,
            value: h.value,
          })),
          approvals: approvals.slice(0, 5).map((a) => ({
            approved_at: a.approvedAt,
            approved_by: a.approvedByName,
            value: a.valueText,
            current: a.current,
            superseded_reason: a.supersededReason ? untrusted(a.supersededReason, 300) : null,
          })),
          open: run.link({ label: t(run.locale, 'ai.action.assignment', { code }), href: entryHref(r), kind: 'open' }),
        },
        count: 1,
      }
    },
  }),

  tool({
    name: 'list_approved_values',
    description:
      'Approved (final, hash-pinned) values of a reporting year: the figures a report may cite. Filter by framework id, exact disclosure code, or text in the disclosure name. Use these, not in-progress assignment values, when the question is about reported figures.',
    input: z.object({
      reporting_year: z.number().int().min(2000).max(2100).optional(),
      framework_id: z.string().max(40).optional(),
      code: z.string().max(60).optional(),
      search: z.string().max(120).optional(),
      limit: limitOf(60),
    }),
    permission: 'reports.view',
    run: async (run, input) => {
      const { sql, orgId } = run.ctx
      const year = input.reporting_year ?? (await latestReportingYear(sql, orgId))
      if (year == null) return { data: { note: 'The organisation has no reporting period yet.' }, count: 0 }
      const periods = await periodsOfYear(sql, orgId, year)
      const entities = await entityNames(run)
      const values = (
        await Promise.all(
          periods.map((periodId) =>
            listApprovedValues(sql, orgId, {
              periodId,
              frameworkId: input.framework_id,
              griCodes: input.code ? [input.code] : undefined,
            }),
          ),
        )
      ).flat()
      const rows = values.filter(
        (v) =>
          !input.search ||
          contains(v.lineItem, input.search) ||
          contains(v.lineItemZh, input.search) ||
          contains(v.griCode, input.search),
      )
      const zh = run.locale === 'zh'
      return {
        data: {
          reporting_year: year,
          matching: rows.length,
          items: rows.slice(0, input.limit ?? 40).map((v) => {
            const title = zh && v.lineItemZh ? v.lineItemZh : v.lineItem
            const entity = entities.get(v.entityId) ?? null
            return {
              cite: run.cite({
                kind: 'value',
                id: v.approvalId,
                label: `${v.griCode} ${title}${entity ? ` (${entity})` : ''}`,
                href: `/data/entry/${encodeURIComponent(v.questionId)}?assignment=${encodeURIComponent(v.assignmentId)}`,
                value: v.valueText,
                unit: v.unit,
                year,
                entity,
                code: v.griCode,
                assignmentId: v.assignmentId,
                contentHash: v.contentHash,
              }),
              code: v.griCode,
              disclosure: title,
              framework: v.frameworkId,
              org_unit: entity,
              value: v.valueText,
              value_unit: v.unit,
              narrative: v.narrativeBody ? untrusted(v.narrativeBody, 1500) : null,
              approved_at: v.approvedAt,
              approved_by: v.approvedByName,
              evidence_files: v.evidenceIds.length,
            }
          }),
        },
        count: rows.length,
      }
    },
  }),

  tool({
    name: 'list_disclosures',
    description:
      'The requirements of one disclosure framework (code, name, unit, section) with how many assignments the signed-in person can see for each and their statuses. Use to find what a framework asks for, or which requirements have no data yet.',
    input: z.object({
      framework_id: z.string().min(1).max(40),
      search: z.string().max(120).optional(),
      only_unassigned: z.boolean().optional(),
      limit: limitOf(60),
    }),
    permission: 'member',
    run: async (run, input) => {
      const items = (await run.ctx.sql`
        SELECT id, section, subsection, gri_code, line_item, unit,
               to_jsonb(questionnaire_item) ->> 'line_item_zh' AS line_item_zh
          FROM questionnaire_item
         WHERE framework_id = ${input.framework_id}
         ORDER BY section, subsection, gri_code, line_item
         LIMIT 600
      `) as Array<{
        id: string
        section: string
        subsection: string
        gri_code: string
        line_item: string
        unit: string | null
        line_item_zh: string | null
      }>
      if (items.length === 0)
        return { data: { note: `No framework with id "${input.framework_id}" is loaded.` }, count: 0 }
      const assignments = await listAssignments(run.ctx)
      const byItem = new Map<string, string[]>()
      for (const a of assignments) {
        const q = (a as Record<string, unknown>).question_id
        if (typeof q !== 'string') continue
        byItem.set(q, [...(byItem.get(q) ?? []), a.status])
      }
      const rows = items.filter((i) => {
        if (input.only_unassigned && byItem.has(i.id)) return false
        return (['gri_code', 'line_item', 'line_item_zh', 'section', 'subsection'] as const).some((k) =>
          contains(i[k], input.search),
        )
      })
      const zh = run.locale === 'zh'
      return {
        data: {
          framework: input.framework_id,
          requirements: items.length,
          with_assignments: items.filter((i) => byItem.has(i.id)).length,
          matching: rows.length,
          items: rows.slice(0, input.limit ?? 40).map((i) => {
            const title = zh && i.line_item_zh ? i.line_item_zh : i.line_item
            const statuses = byItem.get(i.id) ?? []
            return {
              cite: run.cite({
                kind: 'disclosure',
                id: i.id,
                label: `${i.gri_code} ${title}`,
                href: `/data/entry/${encodeURIComponent(i.id)}`,
                unit: i.unit,
                code: i.gri_code,
              }),
              code: i.gri_code,
              disclosure: title,
              section: `${i.section} / ${i.subsection}`,
              value_unit: i.unit,
              assignments: statuses.length,
              statuses: statuses.reduce<Record<string, number>>((acc, s) => ({ ...acc, [s]: (acc[s] ?? 0) + 1 }), {}),
            }
          }),
          open_disclosures: run.link({
            label: t(run.locale, 'ai.action.disclosures'),
            href: '/reports/library',
            kind: 'open',
          }),
        },
        count: rows.length,
      }
    },
  }),

  tool({
    name: 'list_anomalies',
    description:
      "Results of the rule-based data checks on submitted values the signed-in person may see: year-on-year spikes, statistical outliers, missing evidence, unit changes. Each has a severity and a plain description. scope 'mine' narrows to the person's own items.",
    input: z.object({ scope: z.enum(['mine', 'all']).optional(), limit: limitOf(40) }),
    permission: 'analytics.view',
    run: async (run, input) => {
      const scan = await anomalyViews['anomaly-scan'].run(run.ctx, {
        view: 'anomaly-scan',
        scope: input.scope === 'mine' ? 'mine' : undefined,
        include_suppressed: undefined,
        limit: input.limit ?? 25,
      })
      const zh = run.locale === 'zh'
      return {
        data: {
          total: scan.total,
          summary: scan.summary,
          items: scan.anomalies.map((a) => {
            const title = zh && a.line_item_zh ? a.line_item_zh : a.line_item
            return {
              cite: run.cite({
                kind: 'anomaly',
                id: a.id,
                label: `${a.gri_code} ${title}: ${a.headline}`,
                href: '/data/anomalies',
                entity: a.entity_name,
                code: a.gri_code,
                assignmentId: a.assignment_id,
              }),
              type: a.anomaly_type,
              severity: a.severity,
              headline: a.headline,
              detail: a.detail,
              code: a.gri_code,
              disclosure: title,
              org_unit: a.entity_name,
              current_value: a.current,
              prior_value: a.prior,
              prior_year: a.prior_year,
              change_pct: a.delta_pct == null ? null : Number((a.delta_pct * 100).toFixed(1)),
              triage: a.triage_status ?? 'open',
              assignment_id: a.assignment_id,
            }
          }),
          open_anomalies: run.link({
            label: t(run.locale, 'ai.action.anomalies'),
            href: '/data/anomalies',
            kind: 'fix',
          }),
        },
        count: scan.total,
      }
    },
  }),

  tool({
    name: 'list_evidence',
    description:
      'Evidence files attached to one assignment: file name, type, size, who uploaded it and when. Metadata only; file contents are not read.',
    input: z.object({ assignment_id: z.guid() }),
    permission: 'member',
    run: async (run, input) => {
      const row = await visibleAssignment(run.ctx.sql, run.ctx.principal, input.assignment_id)
      if (!row) return { data: { note: 'No such assignment is visible to this person.' }, count: 0 }
      const files = await assignmentEvidence(run.ctx.sql, run.ctx.orgId, input.assignment_id)
      const href = entryHref(row)
      return {
        data: {
          assignment_id: input.assignment_id,
          files: files.map((f) => ({
            cite: run.cite({ kind: 'evidence', id: f.id, label: f.filename.slice(0, 160), href }),
            filename: untrusted(f.filename, 200),
            type: f.file_type,
            size_bytes: f.file_size,
            uploaded_at: iso(f.uploaded_at),
            uploaded_by: f.uploaded_by_name,
          })),
        },
        count: files.length,
      }
    },
  }),

  tool({
    name: 'search_emission_factors',
    description:
      "The emission factor library (the shared library plus the organisation's own factors): kg CO2e per unit by scope, category, activity, region and source. Filter by scope (1-3), region code (e.g. CN, UK, GLOBAL) or text in the activity / category / source.",
    input: z.object({
      scope: z.number().int().min(1).max(3).optional(),
      region: z.string().max(40).optional(),
      search: z.string().max(120).optional(),
      limit: limitOf(30),
    }),
    permission: 'member',
    run: async (run, input) => {
      const all = (await listEmissionFactors(run.ctx.sql, run.ctx.orgId, {
        scope: input.scope,
        region: input.region,
        includeInactive: false,
      })) as unknown as Array<Record<string, unknown> & { id: string }>
      const rows = all.filter((f) =>
        ['fuel_or_activity', 'category', 'subcategory', 'source'].some((k) => contains(f[k], input.search)),
      )
      return {
        data: {
          matching: rows.length,
          items: rows.slice(0, input.limit ?? 20).map((f) => ({
            cite: run.cite({
              kind: 'emission_factor',
              id: f.id,
              label: `${str(f.fuel_or_activity)} (${str(f.region)}, ${str(f.source)})`,
              href: '/data/ef-library',
              value: toDecimalString(f.co2e_per_unit),
              unit: `kgCO2e/${str(f.unit)}`,
            }),
            scope: f.scope,
            category: f.category,
            activity: f.fuel_or_activity,
            region: f.region,
            per_unit: f.unit,
            kgco2e_per_unit: toDecimalString(f.co2e_per_unit),
            source: f.source,
            source_version: f.source_version ?? null,
            valid_from: dateOnly(f.valid_from),
            valid_to: dateOnly(f.valid_to),
            own_factor: f.is_global === false,
          })),
          open_library: run.link({
            label: t(run.locale, 'ai.action.ef_library'),
            href: '/data/ef-library',
            kind: 'open',
          }),
        },
        count: rows.length,
      }
    },
  }),

  tool({
    name: 'list_audit_entries',
    description:
      "The organisation's activity history (audit log), newest first: who did what and when. Filter by date range (ISO dates), exact action name or resource type (e.g. assignment, report). No IP addresses or e-mail addresses are returned.",
    input: z.object({
      from: z.string().max(40).optional(),
      to: z.string().max(40).optional(),
      action: z.string().max(80).optional(),
      resource_type: z.string().max(60).optional(),
      limit: limitOf(30),
    }),
    permission: 'audit.view',
    run: async (run, input) => {
      const valid = (d: string | undefined) => (d && !Number.isNaN(Date.parse(d)) ? new Date(d).toISOString() : null)
      const entries = await listAuditEntries(
        run.ctx.db,
        run.ctx.orgId,
        {
          from: valid(input.from),
          to: valid(input.to),
          actorId: null,
          actions: input.action ? [input.action] : [],
          resourceTypes: input.resource_type ? [input.resource_type] : [],
        },
        input.limit ?? 20,
        0,
      )
      const details = entries.map((e) => (e.details ? redactAuditDetails(e.details) : null))
      return {
        // `details` reaches the model as one string; its figures are facts all the same.
        facts: details,
        data: {
          items: entries.map((e, i) => ({
            cite: run.cite({
              kind: 'audit',
              id: e.id,
              label: `${e.action} · ${iso(e.created_at)?.slice(0, 16).replace('T', ' ') ?? ''}`,
              href: '/admin/audit',
            }),
            at: iso(e.created_at),
            actor: e.user_name,
            action: e.action,
            resource_type: e.resource_type,
            resource_id: e.resource_id,
            details: details[i] ? untrusted(JSON.stringify(details[i]), 600) : null,
          })),
          open_audit: run.link({ label: t(run.locale, 'ai.action.audit'), href: '/admin/audit', kind: 'open' }),
        },
        count: entries.length,
      }
    },
  }),

  tool({
    name: 'list_reports',
    description:
      'Reports the signed-in person may see: title, year, framework, lifecycle state (drafting, in review, pending sign-off, published…), section progress and next due date.',
    input: z.object({}),
    permission: 'reports.view',
    run: async (run) => {
      const view = await reportViews.list.run(run.ctx, { view: 'list' })
      const reports = view.reports as Array<Record<string, unknown> & { id: string }>
      return {
        data: {
          reports: reports.slice(0, 30).map((r) => ({
            cite: run.cite({
              kind: 'report',
              id: r.id,
              label: str(r.title),
              href: `/reports/${encodeURIComponent(r.id)}`,
              year: typeof r.year === 'number' ? r.year : null,
            }),
            report_id: r.id,
            title: untrusted(str(r.title), 200),
            year: r.year,
            framework: r.frameworkId,
            state: r.state,
            owner: r.ownerName ?? null,
            sections: r.sections,
            next_due: r.nextDue ?? null,
            awaiting_your_signature: r.awaitingMySignature === true,
            open: run.link({
              label: t(run.locale, 'ai.action.report', { title: str(r.title).slice(0, 60) }),
              href: `/reports/${encodeURIComponent(r.id)}`,
              kind: 'write',
            }),
          })),
          open_reports: run.link({ label: t(run.locale, 'ai.action.reports'), href: '/reports', kind: 'open' }),
        },
        count: reports.length,
      }
    },
  }),
]

/** The closing call: follow-up questions, the links to offer, and the "not enough data" flag. */
export const SUGGEST_NEXT_TOOL = 'suggest_next'

export const suggestNextInput = z.object({
  insufficient_data: z.boolean().optional(),
  action_ids: z.array(z.string().max(12)).max(3).optional(),
  follow_ups: z.array(z.string().min(1).max(160)).max(3).optional(),
})

function jsonSchemaOf(schema: ZodType): Record<string, unknown> {
  // The draft marker is noise for a tool definition.
  return Object.fromEntries(Object.entries(z.toJSONSchema(schema)).filter(([key]) => key !== '$schema'))
}

/** Tool definitions handed to the model: the data tools plus the closing call. */
export function assistantToolDefinitions(): LlmTool[] {
  return [
    ...ASSISTANT_TOOLS.map((tl) => ({ name: tl.name, description: tl.description, schema: jsonSchemaOf(tl.input) })),
    {
      name: SUGGEST_NEXT_TOOL,
      description:
        'Call once, in the same turn as your final answer. follow_ups: up to three short questions the person might ask next, in their language. action_ids: up to three link ids (a1, a2, …) returned by the tools that the person should open next. insufficient_data: true when the stored data cannot answer the question.',
      schema: jsonSchemaOf(suggestNextInput),
    },
  ]
}

export function findTool(name: string): AssistantTool | undefined {
  return ASSISTANT_TOOLS.find((tl) => tl.name === name)
}

/** True when the caller holds the permission of the endpoint the tool mirrors. */
export function toolAllowed(tl: AssistantTool, ctx: Pick<SessionContext, 'can'>): boolean {
  return satisfies(tl.permission, ctx)
}
