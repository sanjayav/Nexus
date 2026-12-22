/**
 * Report lifecycle — data access and the write paths behind /api/reports.
 *
 * Every write follows the same shape:
 *   1. load the facts (report, section, citations, live source approvals);
 *   2. decide with the pure rules in shared/reports/lifecycle.ts;
 *   3. write in ONE batched transaction whose first statement is a
 *      `nexus_guard(...)` re-check of the state we decided on (sql.transaction
 *      is non-interactive, so a concurrent change rolls the whole
 *      batch back instead of half-applying it), with the audit row inside the
 *      same batch;
 *   4. for milestones (freeze, sign, lock, publish, withdraw) append a hash-chain
 *      record afterwards.
 *
 * Errors are thrown as ReportError(status, code, log?, failures?) — an AppError,
 * so the HTTP kernel answers `{ error, code, failures? }` with the localised
 * `error.<code>` message (server/i18n/errors/lifecycle.ts); the third argument
 * is for the log only.
 */
import * as crypto from 'crypto'
import type { Sql } from '../platform/db.js'
import { firstRow } from '../platform/pgSql.js'
import { AppError } from '../http/errors.js'
import { appendChainRecord } from '../ledger/hashChain.js'
import { canonicalJson } from '../../shared/reports/canonical.js'
import {
  canFinaliseSection,
  canFreeze,
  canLock,
  canPublish,
  canSign,
  canStartReadThrough,
  canSubmitSection,
  citationIds,
  citationStatus,
  civilDate,
  isStale,
  orgTimeZone,
  requiredReaders,
  sectionEditable,
  validateBoardResolution,
  versionLabel,
  type Block,
  type CitationStatus,
  type GateFailure,
  type GateResult,
  type ReportState,
  type SectionBody,
  type SectionStatus,
  type VersionFacts,
  type VersionState,
} from '../../shared/reports/lifecycle.js'
import {
  OUTLINE_TEMPLATES,
  reportTitle,
  selectSections,
  templateForMarket,
  type OutlineTemplateId,
  type ReportLanguage,
} from '../../shared/reports/outlines.js'
import { citationLabel, loadSources, periodsOfYear, type CitableSource } from './sources.js'

export const sha256Hex = (s: string | Buffer) => crypto.createHash('sha256').update(s).digest('hex')
export const contentHashOf = (content: unknown) => sha256Hex(canonicalJson(content))

export class ReportError extends AppError {
  readonly failures?: GateFailure[]
  constructor(status: number, code: string, log?: string, failures?: GateFailure[]) {
    super(status, code, { log: log ?? code, details: failures ? { failures } : undefined })
    this.name = 'ReportError'
    this.failures = failures
  }
}

// A declaration (not an arrow) so a bare `fail(...)` statement narrows like `throw`.
function fail(status: number, code: string, message?: string): never {
  throw new ReportError(status, code, message)
}
const gate = (r: GateResult, code = 'gate_failed', status = 409) => {
  if (!r.ok) throw new ReportError(status, code, `Refused: ${r.failures.map((f) => f.gate).join(', ')}`, r.failures)
}

/** Map a rolled-back guard (`nexus_guard:<code>`) to a 409. */
export function guardCode(e: unknown): string | null {
  return /nexus_guard:([a-z_]+)/.exec(e instanceof Error ? e.message : String(e))?.[1] ?? null
}

async function tx(sql: Sql, queries: unknown[]): Promise<unknown[]> {
  try {
    return await (sql as unknown as { transaction: (q: unknown[]) => Promise<unknown[]> }).transaction(queries)
  } catch (e) {
    const code = guardCode(e)
    if (code) throw new ReportError(409, code, 'The report changed while you were working. Reload and try again.')
    throw e
  }
}

export interface Actor {
  id: string
  email: string
  permissions: Set<string>
  ip: string | null
}

const can = (a: Actor, p: string) => a.permissions.has(p)

// ─── Rows ───────────────────────────────────────────────────────────────────

export interface ReportRow {
  id: string
  org_id: string
  period_id: string
  framework_id: string
  template: OutlineTemplateId
  language: ReportLanguage
  title: string
  state: ReportState
  owner_id: string
  owner_name: string | null
  signatory_ids: string[]
  annual_report_date: string | null
  revision: number
  created_by: string
  created_at: string
  updated_at: string
  period_year: number
  period_start: string | null
  period_end: string | null
  org_country: string | null
}

export interface SectionRow {
  id: string
  report_id: string
  template_key: string
  position: number
  number: string
  chapter: string
  title: string
  mandatory: boolean
  owner_id: string | null
  owner_name: string | null
  reviewer_id: string | null
  reviewer_name: string | null
  due_date: string | null
  status: SectionStatus
  body: SectionBody
  revision: number
  stale: boolean
  editors: string[]
  submitted_by: string | null
  submitted_at: string | null
  finalised_by: string | null
  finalised_by_name: string | null
  finalised_at: string | null
  return_note: string | null
  lock_user_id: string | null
  lock_user_name: string | null
  lock_expires_at: string | null
  updated_by: string | null
  updated_at: string
}

export interface CitationRow {
  id: string
  section_id: string
  assignment_id: string | null
  label: string
  framework_id: string | null
  code: string | null
  line_item: string | null
  value: string | null
  unit: string | null
  approved_at: string | null
  approved_by: string | null
  approved_by_name: string | null
  approval_id: string | null
  fingerprint: string | null
}

export interface VersionRow {
  id: string
  report_id: string
  major: number
  minor: number
  rc: number
  state: VersionState
  snapshot: ReportContent
  content_hash: string
  frozen_by: string
  frozen_by_name: string | null
  frozen_at: string
  withdrawn_by: string | null
  withdrawn_at: string | null
  withdraw_reason: string | null
  board_meeting_date: string | null
  board_resolution_no: string | null
  board_session: string | null
  board_recorded_by: string | null
  board_recorded_at: string | null
  locked_by: string | null
  locked_at: string | null
  published_by: string | null
  published_at: string | null
}

export interface SignatureRow {
  id: string
  version_id: string
  signer_id: string
  signer_name: string | null
  content_hash: string
  comment: string | null
  signed_at: string
  voided_at: string | null
  void_reason: string | null
}

/** node-postgres parses DATE as local midnight; read the local calendar day back (never via UTC). */
export const dateOnly = (v: unknown): string | null => {
  if (!v) return null
  if (v instanceof Date)
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
  return String(v).slice(0, 10)
}
const iso = (v: unknown): string | null => (v ? new Date(v as string).toISOString() : null)

export async function loadReport(sql: Sql, orgId: string, reportId: string): Promise<ReportRow | null> {
  const rows = (await sql`
    SELECT r.*, u.name AS owner_name, rp.year AS period_year, rp.start_date AS period_start, rp.end_date AS period_end,
           o.country AS org_country
    FROM reports r
    JOIN reporting_periods rp ON rp.id = r.period_id AND rp.org_id = r.org_id
    JOIN organisations o ON o.id = r.org_id
    LEFT JOIN users u ON u.id = r.owner_id
    WHERE r.id = ${reportId} AND r.org_id = ${orgId}
  `) as Array<Record<string, unknown>>
  const r = rows[0]
  if (!r) return null
  return {
    ...(r as unknown as ReportRow),
    signatory_ids: (r.signatory_ids as string[] | null) ?? [],
    annual_report_date: dateOnly(r.annual_report_date),
    period_start: dateOnly(r.period_start),
    period_end: dateOnly(r.period_end),
    created_at: iso(r.created_at)!,
    updated_at: iso(r.updated_at)!,
  }
}

export async function loadSections(sql: Sql, reportId: string): Promise<SectionRow[]> {
  const rows = (await sql`
    SELECT s.*, o.name AS owner_name, rv.name AS reviewer_name, f.name AS finalised_by_name, l.name AS lock_user_name
    FROM report_sections s
    LEFT JOIN users o ON o.id = s.owner_id
    LEFT JOIN users rv ON rv.id = s.reviewer_id
    LEFT JOIN users f ON f.id = s.finalised_by
    LEFT JOIN users l ON l.id = s.lock_user_id
    WHERE s.report_id = ${reportId}
    ORDER BY s.position
  `) as Array<Record<string, unknown>>
  return rows.map((r) => ({
    ...(r as unknown as SectionRow),
    editors: (r.editors as string[] | null) ?? [],
    due_date: dateOnly(r.due_date),
    submitted_at: iso(r.submitted_at),
    finalised_at: iso(r.finalised_at),
    lock_expires_at: iso(r.lock_expires_at),
    updated_at: iso(r.updated_at)!,
  }))
}

export async function loadCitations(sql: Sql, reportId: string): Promise<CitationRow[]> {
  const rows = (await sql`
    SELECT c.id, c.section_id, c.assignment_id, c.label, c.framework_id, c.code, c.line_item, trim_scale(c.value)::text AS value, c.unit,
           c.approved_at, c.approved_by, u.name AS approved_by_name, c.approval_id, c.fingerprint
    FROM report_citations c
    LEFT JOIN users u ON u.id = c.approved_by
    WHERE c.report_id = ${reportId}
    ORDER BY c.created_at, c.id
  `) as Array<Record<string, unknown>>
  return rows.map((r) => ({ ...(r as unknown as CitationRow), approved_at: iso(r.approved_at) }))
}

export async function loadVersions(sql: Sql, reportId: string): Promise<VersionRow[]> {
  const rows = (await sql`
    SELECT v.*, u.name AS frozen_by_name
    FROM report_versions v LEFT JOIN users u ON u.id = v.frozen_by
    WHERE v.report_id = ${reportId}
    ORDER BY v.frozen_at DESC
  `) as Array<Record<string, unknown>>
  return rows.map((r) => ({
    ...(r as unknown as VersionRow),
    frozen_at: iso(r.frozen_at)!,
    withdrawn_at: iso(r.withdrawn_at),
    board_meeting_date: dateOnly(r.board_meeting_date),
    board_recorded_at: iso(r.board_recorded_at),
    locked_at: iso(r.locked_at),
    published_at: iso(r.published_at),
  }))
}

export async function loadSignatures(sql: Sql, reportId: string): Promise<SignatureRow[]> {
  const rows = (await sql`
    SELECT s.*, u.name AS signer_name FROM report_signatures s LEFT JOIN users u ON u.id = s.signer_id
    WHERE s.report_id = ${reportId} ORDER BY s.signed_at
  `) as Array<Record<string, unknown>>
  return rows.map((r) => ({
    ...(r as unknown as SignatureRow),
    signed_at: iso(r.signed_at)!,
    voided_at: iso(r.voided_at),
  }))
}

/** Active users of the org with their effective permissions (one query). */
export async function orgPeople(
  sql: Sql,
  orgId: string,
): Promise<Array<{ id: string; name: string; email: string; permissions: string[] }>> {
  const rows = (await sql`
    SELECT u.id, u.name, u.email,
           COALESCE(array_agg(DISTINCT p.resource || '.' || p.action) FILTER (WHERE p.id IS NOT NULL), '{}') AS perms
    FROM users u
    LEFT JOIN user_roles ur ON ur.user_id = u.id
    LEFT JOIN roles r ON r.id = ur.role_id AND r.org_id = u.org_id
    LEFT JOIN role_permissions rp ON rp.role_id = r.id
    LEFT JOIN permissions p ON p.id = rp.permission_id
    WHERE u.org_id = ${orgId} AND u.is_active = true
    GROUP BY u.id, u.name, u.email
    ORDER BY u.name
  `) as Array<{ id: string; name: string; email: string; perms: string[] }>
  return rows.map((r) => ({ id: r.id, name: r.name, email: r.email, permissions: r.perms ?? [] }))
}

// ─── Who may do what ────────────────────────────────────────────────────────

export const canSeeDrafts = (a: Actor) =>
  ['reports.author', 'reports.create', 'reports.publish', 'workflow.approve'].some((p) => can(a, p))

export const canManage = (r: ReportRow, a: Actor) => a.id === r.owner_id || can(a, 'reports.create')

export const canEditSection = (r: ReportRow, s: SectionRow, a: Actor) =>
  can(a, 'reports.author') && (s.owner_id === a.id || r.owner_id === a.id)

export const canReviewSection = (r: ReportRow, s: SectionRow, a: Actor) =>
  (s.reviewer_id === a.id || r.owner_id === a.id || can(a, 'workflow.approve')) &&
  ['reports.author', 'reports.create', 'workflow.review', 'workflow.approve'].some((p) => can(a, p))

/** Readers of a report whose drafts they cannot see get versions only (and only from 待签批 on). */
export function visibleTo(r: ReportRow, a: Actor): boolean {
  if (canSeeDrafts(a)) return true
  if (r.signatory_ids.includes(a.id)) return r.state !== 'drafting' && r.state !== 'in_review'
  if (can(a, 'reports.signoff') || can(a, 'audit.view'))
    return ['pending_signoff', 'locked', 'published'].includes(r.state)
  return r.state === 'published'
}

// ─── Citation status + reconcile (stale detection) ─────────────────────────

export interface CitationView extends CitationRow {
  status: CitationStatus
  current: {
    value: string | null
    unit: string | null
    approvalId: string | null
    approvedAt: string | null
    approvedByName: string | null
  } | null
}

export async function citationViews(
  sql: Sql,
  orgId: string,
  r: ReportRow,
  cites: CitationRow[],
): Promise<CitationView[]> {
  const ids = [...new Set(cites.map((c) => c.assignment_id).filter((x): x is string => !!x))]
  const periods = await periodsOfYear(sql, orgId, r.period_year)
  const sources = await loadSources(sql, orgId, periods, ids)
  return cites.map((c) => {
    const src = c.assignment_id ? sources.get(c.assignment_id) : undefined
    const status = citationStatus(
      { fingerprint: c.fingerprint },
      { exists: !!src, inScope: !!src, approved: !!src?.approval, fingerprint: src?.approval?.contentHash ?? null },
    )
    return {
      ...c,
      status,
      current: src
        ? {
            value: src.approval?.valueText ?? src.value,
            unit: src.approval?.unit ?? src.unit,
            approvalId: src.approval?.approvalId ?? null,
            approvedAt: src.approval?.approvedAt ?? null,
            approvedByName: src.approval?.approvedByName ?? null,
          }
        : null,
    }
  })
}

const sectionCiteStatuses = (s: SectionRow, views: CitationView[]) => {
  const ids = new Set(citationIds(s.body))
  return views.filter((v) => v.section_id === s.id && ids.has(v.id))
}

/**
 * Persist the stale flag of every section and demote a 已定稿 section whose
 * citation went stale back to 待审阅 (only while the report is still being
 * written or read through; a frozen candidate is protected by gate L4 instead).
 * Returns the sections as they are after the reconcile. With `persist: false`
 * (a read in the read-only public demo) the same view is computed and nothing
 * is written.
 */
export async function reconcile(
  sql: Sql,
  orgId: string,
  r: ReportRow,
  sections: SectionRow[],
  views: CitationView[],
  persist = true,
): Promise<SectionRow[]> {
  const writes: unknown[] = []
  const next = sections.map((s) => {
    const stale = sectionCiteStatuses(s, views).some((v) => isStale(v.status))
    const demote = stale && s.status === 'final' && (r.state === 'drafting' || r.state === 'in_review')
    if (stale === s.stale && !demote) return s
    const status: SectionStatus = demote ? 'in_review' : s.status
    const details = JSON.stringify({ section_id: s.id, number: s.number, demoted: demote })
    // One statement: the audit row exists only if this request made the change.
    writes.push(sql`
      WITH u AS (
        UPDATE report_sections SET stale = ${stale}, status = ${status},
               finalised_by = CASE WHEN ${demote} THEN NULL ELSE finalised_by END,
               finalised_at = CASE WHEN ${demote} THEN NULL ELSE finalised_at END
        WHERE id = ${s.id} AND status = ${s.status} AND (stale IS DISTINCT FROM ${stale} OR status IS DISTINCT FROM ${status})
        RETURNING id
      )
      INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details)
      SELECT ${orgId}, NULL, ${stale ? 'report.section_stale' : 'report.section_fresh'}, 'report', ${r.id}, ${details}::jsonb FROM u
    `)
    return {
      ...s,
      stale,
      status,
      finalised_by: demote ? null : s.finalised_by,
      finalised_at: demote ? null : s.finalised_at,
    }
  })
  if (persist && writes.length > 0) await tx(sql, writes)
  return next
}

function auditQ(
  sql: Sql,
  orgId: string,
  actor: Actor | null,
  action: string,
  reportId: string,
  details: Record<string, unknown>,
) {
  return sql`
    INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
    VALUES (${orgId}, ${actor?.id ?? null}, ${action}, 'report', ${reportId}, ${JSON.stringify(details)}::jsonb, ${actor?.ip ?? null})
  `
}

// ─── Content (what is read, frozen and hashed) ──────────────────────────────

export interface ContentCitation {
  id: string
  sectionId: string
  assignmentId: string | null
  approvalId: string | null
  approvalHash: string | null
  frameworkId: string | null
  code: string | null
  lineItem: string | null
  label: string
  value: string | null
  unit: string | null
  approvedAt: string | null
  approvedBy: { id: string | null; name: string | null }
}

export interface ContentSection {
  id: string
  key: string
  number: string
  chapter: string
  title: string
  owner: { id: string | null; name: string | null }
  finalisedBy: { id: string | null; name: string | null }
  finalisedAt: string | null
  body: SectionBody
}

export interface ReportContent {
  schema: 'nexus.report.content.v1'
  report: { id: string; title: string; language: ReportLanguage; template: OutlineTemplateId; frameworkId: string }
  organisation: {
    id: string
    name: string
    legalName: string | null
    country: string | null
    stockCodeA: string | null
    stockCodeH: string | null
    uscc: string | null
  }
  period: { id: string; year: number; startDate: string | null; endDate: string | null }
  sections: ContentSection[]
  citations: ContentCitation[]
  contentIndex: Array<{
    code: string
    lineItem: string
    status: 'fully' | 'partially' | 'omitted'
    approved: number
    total: number
  }>
}

/** Hash of what a reader reads (text + pinned figures), excluding workflow metadata — read receipts bind to it. */
export function readingHashOf(c: Pick<ReportContent, 'sections' | 'citations'>): string {
  return contentHashOf({
    sections: c.sections.map((s) => ({ id: s.id, number: s.number, title: s.title, body: s.body })),
    citations: c.citations.map((x) => ({ id: x.id, value: x.value, unit: x.unit, approvalHash: x.approvalHash })),
  })
}

export async function buildContent(
  sql: Sql,
  orgId: string,
  r: ReportRow,
  sections: SectionRow[],
  cites: CitationRow[],
): Promise<ReportContent> {
  const orgRows = (await sql`
    SELECT o.id, o.name, o.legal_name, o.country,
           to_jsonb(o)->>'name_zh' AS name_zh, to_jsonb(o)->>'legal_name_zh' AS legal_name_zh,
           to_jsonb(o)->>'stock_code_a' AS stock_code_a, to_jsonb(o)->>'stock_code_h' AS stock_code_h,
           to_jsonb(o)->>'uscc' AS uscc
    FROM organisations o WHERE o.id = ${orgId}
  `) as Array<{
    id: string
    name: string
    legal_name: string | null
    country: string | null
    name_zh: string | null
    legal_name_zh: string | null
    stock_code_a: string | null
    stock_code_h: string | null
    uscc: string | null
  }>
  const o = firstRow(orgRows, 'organisations (report owner org)')
  const zh = r.language === 'zh'
  const indexRows = (await sql`
    WITH scope AS (
      SELECT gri_code, line_item, MIN(to_jsonb(questionnaire_item)->>'line_item_zh') AS line_item_zh
      FROM questionnaire_item WHERE framework_id = ${r.framework_id} GROUP BY gri_code, line_item
    ),
    agg AS (
      SELECT qa.gri_code, qa.line_item, COUNT(*)::int AS total, COUNT(*) FILTER (WHERE qa.status = 'approved')::int AS approved
      FROM question_assignments qa
      WHERE qa.org_id = ${orgId} AND qa.period_id = ${r.period_id}
      GROUP BY qa.gri_code, qa.line_item
    )
    SELECT s.gri_code, s.line_item, s.line_item_zh, COALESCE(a.total, 0) AS total, COALESCE(a.approved, 0) AS approved
    FROM scope s LEFT JOIN agg a ON a.gri_code = s.gri_code AND a.line_item = s.line_item
    ORDER BY s.gri_code, s.line_item
  `) as Array<{ gri_code: string; line_item: string; line_item_zh: string | null; total: number; approved: number }>

  const sectionOrder = new Map(sections.map((s) => [s.id, s.position]))
  const referenced = new Set(sections.flatMap((s) => citationIds(s.body)))
  const citations: ContentCitation[] = cites
    .filter((c) => referenced.has(c.id))
    .sort((a, b) => sectionOrder.get(a.section_id)! - sectionOrder.get(b.section_id)! || a.id.localeCompare(b.id))
    .map((c) => ({
      id: c.id,
      sectionId: c.section_id,
      assignmentId: c.assignment_id,
      approvalId: c.approval_id,
      approvalHash: c.fingerprint,
      frameworkId: c.framework_id,
      code: c.code,
      lineItem: c.line_item,
      label: c.label,
      value: c.value,
      unit: c.unit,
      approvedAt: c.approved_at,
      approvedBy: { id: c.approved_by, name: c.approved_by_name },
    }))

  return {
    schema: 'nexus.report.content.v1',
    report: { id: r.id, title: r.title, language: r.language, template: r.template, frameworkId: r.framework_id },
    organisation: {
      id: o.id,
      name: (zh ? o.name_zh : null) || o.name,
      legalName: (zh ? o.legal_name_zh : null) || o.legal_name,
      country: o.country,
      stockCodeA: o.stock_code_a,
      stockCodeH: o.stock_code_h,
      uscc: o.uscc,
    },
    period: { id: r.period_id, year: r.period_year, startDate: r.period_start, endDate: r.period_end },
    sections: sections.map((s) => ({
      id: s.id,
      key: s.template_key,
      number: s.number,
      chapter: s.chapter,
      title: s.title,
      owner: { id: s.owner_id, name: s.owner_name },
      finalisedBy: { id: s.finalised_by, name: s.finalised_by_name },
      finalisedAt: s.finalised_at,
      body: s.body,
    })),
    citations,
    contentIndex: indexRows.map((x) => ({
      code: x.gri_code,
      lineItem: (zh ? x.line_item_zh : null) || x.line_item,
      status: x.total === 0 ? 'omitted' : x.approved === x.total ? 'fully' : x.approved > 0 ? 'partially' : 'omitted',
      approved: x.approved,
      total: x.total,
    })),
  }
}

// ─── Bundle (everything a view needs, reconciled) ───────────────────────────

export interface Bundle {
  report: ReportRow
  sections: SectionRow[]
  citations: CitationView[]
  versions: VersionRow[]
  signatures: SignatureRow[]
  receipts: Array<{ user_id: string; content_hash: string; read_at: string }>
}

/** `persist: false` reads without writing the reconciled stale flags (the read-only public demo). */
export async function loadBundle(
  sql: Sql,
  orgId: string,
  reportId: string,
  opts: { persist?: boolean } = {},
): Promise<Bundle> {
  const report = await loadReport(sql, orgId, reportId)
  if (!report) return fail(404, 'not_found', 'Report not found')
  const [rawSections, cites, versions, signatures, receipts] = await Promise.all([
    loadSections(sql, report.id),
    loadCitations(sql, report.id),
    loadVersions(sql, report.id),
    loadSignatures(sql, report.id),
    sql`SELECT user_id, content_hash, read_at FROM report_read_receipts WHERE report_id = ${reportId}` as unknown as Promise<
      Array<{ user_id: string; content_hash: string; read_at: string }>
    >,
  ])
  const citations = await citationViews(sql, orgId, report, cites)
  const sections = await reconcile(sql, orgId, report, rawSections, citations, opts.persist ?? true)
  return { report, sections, citations, versions, signatures, receipts }
}

export function sectionFacts(s: SectionRow, views: CitationView[]) {
  return {
    status: s.status,
    body: s.body,
    editors: s.editors,
    submittedBy: s.submitted_by,
    citations: sectionCiteStatuses(s, views).map((v) => ({ id: v.id, status: v.status, label: v.label })),
  }
}

export function openVersion(b: Bundle): VersionRow | null {
  return b.versions.find((v) => v.state === 'candidate' || v.state === 'locked') ?? null
}

/** Facts about a frozen version, with the stored snapshot re-hashed and its sources re-checked now. */
export function versionFacts(b: Bundle, v: VersionRow): VersionFacts {
  const ids = v.snapshot.citations.map((c) => c.id)
  const staleSources = b.citations.filter((c) => ids.includes(c.id) && c.status !== 'ok').length
  return {
    state: v.state,
    contentHash: v.content_hash,
    recomputedHash: contentHashOf(v.snapshot),
    frozenBy: v.frozen_by,
    frozenAt: v.frozen_at,
    signatures: b.signatures
      .filter((s) => s.version_id === v.id)
      .map((s) => ({ signerId: s.signer_id, contentHash: s.content_hash, voided: !!s.voided_at })),
    boardMeetingDate: v.board_meeting_date,
    staleSources,
  }
}

// ─── Create ─────────────────────────────────────────────────────────────────

async function assertPeople(
  sql: Sql,
  orgId: string,
  ids: Array<string | null | undefined>,
  need: (perms: Set<string>) => boolean,
  code: string,
) {
  const wanted = [...new Set(ids.filter((x): x is string => !!x))]
  if (wanted.length === 0) return
  const people = await orgPeople(sql, orgId)
  for (const id of wanted) {
    const p = people.find((x) => x.id === id)
    if (!p) fail(404, 'user_not_found', 'User not found in this organisation')
    if (!need(new Set(p.permissions))) fail(422, code)
  }
}

export async function createReport(
  sql: Sql,
  orgId: string,
  a: Actor,
  input: {
    periodId: string
    ownerId?: string | null
    signatoryIds?: string[]
    sectionKeys?: string[] | null
    annualReportDate?: string | null
    language?: ReportLanguage | null
  },
): Promise<{ id: string }> {
  if (!can(a, 'reports.create')) fail(403, 'forbidden')
  const periodRows = (await sql`
    SELECT rp.id, rp.year, rp.framework_id, o.country FROM reporting_periods rp JOIN organisations o ON o.id = rp.org_id
    WHERE rp.id = ${input.periodId} AND rp.org_id = ${orgId}
  `) as Array<{ id: string; year: number; framework_id: string; country: string | null }>
  const p = periodRows[0]
  if (!p) fail(404, 'period_not_found', 'Reporting period not found')
  const existing = (await sql`SELECT id FROM reports WHERE org_id = ${orgId} AND period_id = ${p.id}`) as unknown[]
  if (existing.length > 0) fail(409, 'report_exists', 'This reporting period already has a report')

  const ownerId = input.ownerId ?? a.id
  const signatories = [...new Set(input.signatoryIds ?? [])]
  await assertPeople(
    sql,
    orgId,
    [ownerId],
    (perms) => perms.has('reports.author') || perms.has('reports.create'),
    'owner_not_eligible',
  )
  await assertPeople(sql, orgId, signatories, (perms) => perms.has('reports.signoff'), 'signatory_not_eligible')
  if (signatories.includes(ownerId)) fail(422, 'owner_is_signatory', 'The report owner cannot also sign it off')

  const template = templateForMarket(p.country)
  const language: ReportLanguage = input.language ?? (template === 'cn-sse' ? 'zh' : 'en')
  const keys = input.sectionKeys ?? null
  if (keys) {
    const known = new Set(OUTLINE_TEMPLATES[template].sections.map((s) => s.key))
    if (keys.some((k) => !known.has(k))) fail(422, 'unknown_section')
  }
  const outline = selectSections(template, keys)
  const id = crypto.randomUUID()
  const title = reportTitle(p.year, language, p.framework_id)
  await tx(sql, [
    sql`
      INSERT INTO reports (id, org_id, period_id, framework_id, template, language, title, owner_id, signatory_ids, annual_report_date, created_by)
      VALUES (${id}, ${orgId}, ${p.id}, ${p.framework_id}, ${template}, ${language}, ${title}, ${ownerId}, ${signatories}::uuid[],
              ${input.annualReportDate ?? null}, ${a.id})
    `,
    ...outline.map(
      (s, i) => sql`
      INSERT INTO report_sections (report_id, org_id, template_key, position, number, chapter, title, mandatory)
      VALUES (${id}, ${orgId}, ${s.key}, ${i + 1}, ${s.number}, ${s.chapter[language]}, ${s.title[language]}, ${s.mandatory})
    `,
    ),
    auditQ(sql, orgId, a, 'report.created', id, {
      period_id: p.id,
      template,
      language,
      sections: outline.length,
      owner_id: ownerId,
      signatory_ids: signatories,
    }),
  ])
  return { id }
}

export async function updateSettings(
  sql: Sql,
  orgId: string,
  a: Actor,
  input: {
    reportId: string
    ownerId?: string
    signatoryIds?: string[]
    annualReportDate?: string | null
  },
) {
  const r = await loadReport(sql, orgId, input.reportId)
  if (!r) return fail(404, 'not_found')
  if (!canManage(r, a)) fail(403, 'forbidden')
  if (r.state !== 'drafting' && r.state !== 'in_review')
    fail(409, 'report_frozen', 'Settings are fixed once the report is frozen')
  const ownerId = input.ownerId ?? r.owner_id
  const signatories = input.signatoryIds ? [...new Set(input.signatoryIds)] : r.signatory_ids
  await assertPeople(
    sql,
    orgId,
    [ownerId],
    (perms) => perms.has('reports.author') || perms.has('reports.create'),
    'owner_not_eligible',
  )
  await assertPeople(sql, orgId, signatories, (perms) => perms.has('reports.signoff'), 'signatory_not_eligible')
  if (signatories.includes(ownerId)) fail(422, 'owner_is_signatory')
  const annual = input.annualReportDate === undefined ? r.annual_report_date : input.annualReportDate
  await tx(sql, [
    sql`SELECT nexus_guard(EXISTS(SELECT 1 FROM reports WHERE id = ${r.id} AND revision = ${r.revision}), 'conflict')`,
    sql`UPDATE reports SET owner_id = ${ownerId}, signatory_ids = ${signatories}::uuid[], annual_report_date = ${annual},
               revision = revision + 1, updated_at = now() WHERE id = ${r.id}`,
    auditQ(sql, orgId, a, 'report.settings_updated', r.id, {
      owner_id: ownerId,
      signatory_ids: signatories,
      annual_report_date: annual,
    }),
  ])
}

export async function assignSection(
  sql: Sql,
  orgId: string,
  a: Actor,
  input: {
    sectionId: string
    ownerId: string | null
    reviewerId: string | null
    dueDate: string | null
  },
) {
  const s = await sectionWithReport(sql, orgId, input.sectionId)
  if (!canManage(s.report, a)) fail(403, 'forbidden')
  if (s.report.state === 'pending_signoff' || s.report.state === 'locked' || s.report.state === 'published')
    fail(409, 'report_frozen')
  if (input.ownerId && input.ownerId === input.reviewerId)
    fail(422, 'reviewer_is_owner', 'The reviewer must be someone other than the section owner')
  await assertPeople(sql, orgId, [input.ownerId], (perms) => perms.has('reports.author'), 'owner_not_eligible')
  await assertPeople(
    sql,
    orgId,
    [input.reviewerId],
    (perms) => ['reports.author', 'reports.create', 'workflow.review', 'workflow.approve'].some((p) => perms.has(p)),
    'reviewer_not_eligible',
  )
  await tx(sql, [
    sql`UPDATE report_sections SET owner_id = ${input.ownerId}, reviewer_id = ${input.reviewerId}, due_date = ${input.dueDate},
               updated_by = ${a.id}, updated_at = now() WHERE id = ${s.section.id}`,
    auditQ(sql, orgId, a, 'report.section_assigned', s.report.id, {
      section_id: s.section.id,
      number: s.section.number,
      owner_id: input.ownerId,
      reviewer_id: input.reviewerId,
      due_date: input.dueDate,
    }),
  ])
}

async function sectionWithReport(sql: Sql, orgId: string, sectionId: string) {
  const rows =
    (await sql`SELECT report_id FROM report_sections WHERE id = ${sectionId} AND org_id = ${orgId}`) as Array<{
      report_id: string
    }>
  const row = rows[0]
  if (!row) return fail(404, 'not_found', 'Section not found')
  const report = (await loadReport(sql, orgId, row.report_id))!
  const section = (await loadSections(sql, report.id)).find((s) => s.id === sectionId)!
  return { report, section }
}

// ─── Section edit lease (one author per section) ────────────────────────────

const LEASE_MINUTES = 10

export async function acquireLock(sql: Sql, orgId: string, a: Actor, sectionId: string) {
  const { report, section } = await sectionWithReport(sql, orgId, sectionId)
  if (!canEditSection(report, section, a)) fail(403, 'forbidden')
  if (!sectionEditable(report.state, section.status)) fail(409, 'not_editable')
  const rows = (await sql`
    UPDATE report_sections SET lock_user_id = ${a.id}, lock_expires_at = now() + make_interval(mins => ${LEASE_MINUTES})
    WHERE id = ${sectionId} AND (lock_user_id IS NULL OR lock_user_id = ${a.id} OR lock_expires_at < now())
    RETURNING lock_expires_at
  `) as Array<{ lock_expires_at: string }>
  const lease = rows[0]
  if (!lease) {
    throw new ReportError(423, 'locked_by_other', `${section.lock_user_name ?? ''}`.trim() || 'Locked', [
      { gate: 'lock', detail: { user: section.lock_user_name, until: section.lock_expires_at } },
    ])
  }
  return { lockedUntil: iso(lease.lock_expires_at) }
}

export async function releaseLock(sql: Sql, orgId: string, a: Actor, sectionId: string) {
  await sql`UPDATE report_sections SET lock_user_id = NULL, lock_expires_at = NULL WHERE id = ${sectionId} AND org_id = ${orgId} AND lock_user_id = ${a.id}`
}

// ─── Save section content ───────────────────────────────────────────────────

export async function saveSection(
  sql: Sql,
  orgId: string,
  a: Actor,
  input: {
    sectionId: string
    baseRevision: number
    blocks: Block[]
    newCitations: Array<{ id: string; assignmentId: string }>
  },
): Promise<{ revision: number }> {
  const { report, section } = await sectionWithReport(sql, orgId, input.sectionId)
  if (!canEditSection(report, section, a)) fail(403, 'forbidden')
  if (!sectionEditable(report.state, section.status))
    fail(409, 'not_editable', 'This section is read-only in its current state')
  if (section.revision !== input.baseRevision)
    fail(409, 'conflict', 'Someone else saved this section. Reload to see their changes.')
  if (
    section.lock_user_id &&
    section.lock_user_id !== a.id &&
    section.lock_expires_at &&
    new Date(section.lock_expires_at) > new Date()
  ) {
    fail(423, 'locked_by_other')
  }
  const body: SectionBody = { v: 1, blocks: input.blocks }
  const referenced = citationIds(body)
  const existing = await loadCitations(sql, report.id)
  const mine = new Set(existing.filter((c) => c.section_id === section.id).map((c) => c.id))
  const foreign = new Set(existing.filter((c) => c.section_id !== section.id).map((c) => c.id))
  const fresh = new Map(input.newCitations.map((c) => [c.id, c.assignmentId]))
  for (const id of referenced) {
    if (foreign.has(id)) fail(422, 'citation_in_other_section')
    if (!mine.has(id) && !fresh.has(id)) fail(422, 'unknown_citation')
  }
  const toCreate = [...fresh.entries()].filter(([id]) => referenced.includes(id) && !mine.has(id) && !foreign.has(id))
  const periods = await periodsOfYear(sql, orgId, report.period_year)
  const sources = await loadSources(
    sql,
    orgId,
    periods,
    toCreate.map(([, aid]) => aid),
  )
  const inserts = toCreate.map(([id, assignmentId]) => {
    const src = sources.get(assignmentId)
    if (!src) return fail(404, 'source_not_found', "That value is not in this report's reporting year")
    return insertCitationQ(sql, orgId, report, section.id, id, src, a)
  })
  const orphans = [...mine].filter((id) => !referenced.includes(id))
  await tx(sql, [
    sql`SELECT nexus_guard(EXISTS(SELECT 1 FROM reports WHERE id = ${report.id} AND state IN ('drafting', 'in_review')), 'report_state')`,
    sql`SELECT nexus_guard(EXISTS(SELECT 1 FROM report_sections WHERE id = ${section.id} AND revision = ${input.baseRevision}
           AND status IN ('not_started', 'drafting', 'returned')
           AND (lock_user_id IS NULL OR lock_user_id = ${a.id} OR lock_expires_at < now())), 'conflict')`,
    ...inserts,
    sql`DELETE FROM report_citations WHERE section_id = ${section.id} AND id = ANY(${orphans}::uuid[])`,
    sql`UPDATE report_sections SET body = ${JSON.stringify(body)}::jsonb, revision = revision + 1,
           status = CASE WHEN status IN ('not_started', 'returned') THEN 'drafting' ELSE status END,
           editors = CASE WHEN ${a.id}::uuid = ANY(editors) THEN editors ELSE array_append(editors, ${a.id}::uuid) END,
           lock_user_id = ${a.id}, lock_expires_at = now() + make_interval(mins => ${LEASE_MINUTES}),
           updated_by = ${a.id}, updated_at = now()
        WHERE id = ${section.id}`,
    auditQ(sql, orgId, a, 'report.section_saved', report.id, {
      section_id: section.id,
      number: section.number,
      revision: input.baseRevision + 1,
      citations_added: toCreate.length,
      citations_removed: orphans.length,
    }),
  ])
  return { revision: input.baseRevision + 1 }
}

function insertCitationQ(
  sql: Sql,
  orgId: string,
  r: ReportRow,
  sectionId: string,
  id: string,
  src: CitableSource,
  a: Actor,
) {
  const ap = src.approval
  return sql`
    INSERT INTO report_citations (id, report_id, section_id, org_id, assignment_id, label, framework_id, code, line_item, value, unit,
                                  approved_at, approved_by, approval_id, fingerprint, created_by, pinned_by, pinned_at)
    VALUES (${id}, ${r.id}, ${sectionId}, ${orgId}, ${src.assignmentId}, ${citationLabel(src, r.language)}, ${src.frameworkId}, ${src.code}, ${src.lineItem},
            ${ap?.valueText ?? null}, ${ap?.unit ?? src.unit}, ${ap?.approvedAt ?? null}, ${ap?.approvedBy ?? null},
            ${ap?.approvalId ?? null}, ${ap?.contentHash ?? null}, ${a.id}, ${ap ? a.id : null}, ${ap ? new Date().toISOString() : null})
  `
}

/** 更新为新数值: pin a citation to the source's current approval. */
export async function acceptValue(sql: Sql, orgId: string, a: Actor, citationId: string) {
  const rows =
    (await sql`SELECT section_id FROM report_citations WHERE id = ${citationId} AND org_id = ${orgId}`) as Array<{
      section_id: string
    }>
  const row = rows[0]
  if (!row) fail(404, 'not_found')
  const { report, section } = await sectionWithReport(sql, orgId, row.section_id)
  if (!canEditSection(report, section, a)) fail(403, 'forbidden')
  if (report.state !== 'drafting' && report.state !== 'in_review') fail(409, 'report_frozen')
  if (section.status === 'final') fail(409, 'not_editable')
  const cite = (await loadCitations(sql, report.id)).find((c) => c.id === citationId)!
  // One view per citation passed in.
  const view = firstRow(await citationViews(sql, orgId, report, [cite]), 'citationViews')
  if (view.status === 'ok') return
  if (view.status !== 'available' && view.status !== 'changed')
    fail(409, 'source_not_approved', 'The source value is not approved')
  const periods = await periodsOfYear(sql, orgId, report.period_year)
  const src = (await loadSources(sql, orgId, periods, [cite.assignment_id!])).get(cite.assignment_id!)!
  const ap = src.approval!
  await tx(sql, [
    sql`SELECT nexus_guard(EXISTS(SELECT 1 FROM report_sections WHERE id = ${section.id} AND status = ${section.status}), 'conflict')`,
    sql`UPDATE report_citations SET value = ${ap.valueText}, unit = ${ap.unit ?? src.unit}, approved_at = ${ap.approvedAt},
           approved_by = ${ap.approvedBy}, approval_id = ${ap.approvalId}, fingerprint = ${ap.contentHash},
           pinned_by = ${a.id}, pinned_at = now()
        WHERE id = ${citationId}`,
    sql`UPDATE report_sections SET revision = revision + 1, updated_by = ${a.id}, updated_at = now(),
           editors = CASE WHEN ${a.id}::uuid = ANY(editors) THEN editors ELSE array_append(editors, ${a.id}::uuid) END
        WHERE id = ${section.id}`,
    auditQ(sql, orgId, a, 'report.citation_accepted', report.id, {
      section_id: section.id,
      citation_id: citationId,
      from: { value: cite.value, approval_id: cite.approval_id },
      to: { value: ap.valueText, approval_id: ap.approvalId },
    }),
  ])
}

// ─── Section workflow ───────────────────────────────────────────────────────

export async function submitSection(sql: Sql, orgId: string, a: Actor, sectionId: string) {
  const { report } = await sectionWithReport(sql, orgId, sectionId)
  const b = await loadBundle(sql, orgId, report.id)
  const s = b.sections.find((x) => x.id === sectionId)!
  if (!canEditSection(b.report, s, a)) fail(403, 'forbidden')
  if (b.report.state !== 'drafting' && b.report.state !== 'in_review') fail(409, 'report_frozen')
  if (s.status !== 'drafting') fail(409, 'illegal_transition', `Cannot submit a section that is ${s.status}`)
  gate(canSubmitSection(sectionFacts(s, b.citations)), 'gate_failed', 422)
  await tx(sql, [
    sql`SELECT nexus_guard(EXISTS(SELECT 1 FROM report_sections WHERE id = ${s.id} AND status = 'drafting' AND revision = ${s.revision}), 'conflict')`,
    sql`UPDATE report_sections SET status = 'in_review', submitted_by = ${a.id}, submitted_at = now(), return_note = NULL,
           lock_user_id = NULL, lock_expires_at = NULL, updated_by = ${a.id}, updated_at = now() WHERE id = ${s.id}`,
    auditQ(sql, orgId, a, 'report.section_submitted', b.report.id, { section_id: s.id, number: s.number }),
  ])
}

export async function returnSection(sql: Sql, orgId: string, a: Actor, sectionId: string, note: string) {
  const { report, section: s } = await sectionWithReport(sql, orgId, sectionId)
  if (!canReviewSection(report, s, a)) fail(403, 'forbidden')
  if (report.state !== 'drafting' && report.state !== 'in_review') fail(409, 'report_frozen')
  if (s.status !== 'in_review') fail(409, 'illegal_transition')
  if (note.trim().length < 2) fail(422, 'reason_required', 'A note is required when returning a section')
  await tx(sql, [
    sql`SELECT nexus_guard(EXISTS(SELECT 1 FROM report_sections WHERE id = ${s.id} AND status = 'in_review'), 'conflict')`,
    sql`UPDATE report_sections SET status = 'returned', return_note = ${note.trim()}, updated_by = ${a.id}, updated_at = now() WHERE id = ${s.id}`,
    auditQ(sql, orgId, a, 'report.section_returned', report.id, {
      section_id: s.id,
      number: s.number,
      note: note.trim(),
    }),
  ])
}

export async function finaliseSection(sql: Sql, orgId: string, a: Actor, sectionId: string) {
  const { report } = await sectionWithReport(sql, orgId, sectionId)
  const b = await loadBundle(sql, orgId, report.id)
  const s = b.sections.find((x) => x.id === sectionId)!
  if (!canReviewSection(b.report, s, a)) fail(403, 'forbidden')
  if (b.report.state !== 'drafting' && b.report.state !== 'in_review') fail(409, 'report_frozen')
  if (s.status !== 'in_review') fail(409, 'illegal_transition')
  gate(canFinaliseSection(sectionFacts(s, b.citations), a.id), 'gate_failed', 422)
  await tx(sql, [
    sql`SELECT nexus_guard(EXISTS(SELECT 1 FROM report_sections WHERE id = ${s.id} AND status = 'in_review' AND revision = ${s.revision}), 'conflict')`,
    sql`UPDATE report_sections SET status = 'final', finalised_by = ${a.id}, finalised_at = now(), editors = '{}', stale = false,
           updated_by = ${a.id}, updated_at = now() WHERE id = ${s.id}`,
    auditQ(sql, orgId, a, 'report.section_finalised', b.report.id, {
      section_id: s.id,
      number: s.number,
      revision: s.revision,
    }),
  ])
}

export async function reopenSection(sql: Sql, orgId: string, a: Actor, sectionId: string, reason: string) {
  const { report, section: s } = await sectionWithReport(sql, orgId, sectionId)
  if (!canReviewSection(report, s, a) && !canManage(report, a)) fail(403, 'forbidden')
  if (report.state !== 'drafting' && report.state !== 'in_review')
    fail(409, 'report_frozen', 'Withdraw the candidate before reopening a section')
  if (s.status !== 'final' && s.status !== 'in_review') fail(409, 'illegal_transition')
  if (reason.trim().length < 2) fail(422, 'reason_required')
  await tx(sql, [
    sql`SELECT nexus_guard(EXISTS(SELECT 1 FROM report_sections WHERE id = ${s.id} AND status = ${s.status}), 'conflict')`,
    sql`UPDATE report_sections SET status = 'drafting', finalised_by = NULL, finalised_at = NULL, return_note = ${reason.trim()},
           updated_by = ${a.id}, updated_at = now() WHERE id = ${s.id}`,
    // Reading the report again is required once content can change.
    auditQ(sql, orgId, a, 'report.section_reopened', report.id, {
      section_id: s.id,
      number: s.number,
      reason: reason.trim(),
      from: s.status,
    }),
  ])
}

// ─── Report workflow ────────────────────────────────────────────────────────

async function draftFacts(sql: Sql, orgId: string, b: Bundle) {
  const content = await buildContent(sql, orgId, b.report, b.sections, b.citations)
  const readingHash = readingHashOf(content)
  return {
    content,
    readingHash,
    facts: {
      state: b.report.state,
      ownerId: b.report.owner_id,
      signatoryIds: b.report.signatory_ids,
      sections: b.sections.map((s) => ({
        id: s.id,
        status: s.status,
        ownerId: s.owner_id,
        number: s.number,
        staleCount: sectionCiteStatuses(s, b.citations).filter((v) => isStale(v.status)).length,
      })),
      contentHash: readingHash,
      receipts: b.receipts.map((r) => ({ userId: r.user_id, contentHash: r.content_hash })),
    },
  }
}

export async function reportGates(sql: Sql, orgId: string, b: Bundle, a: Actor) {
  const d = await draftFacts(sql, orgId, b)
  const v = openVersion(b)
  const vf = v ? versionFacts(b, v) : null
  const tz = orgTimeZone(b.report.org_country)
  const today = civilDate(new Date(), tz)
  return {
    readingHash: d.readingHash,
    requiredReaders: requiredReaders(d.facts),
    readThrough: canStartReadThrough(d.facts),
    freeze: canFreeze(d.facts, a.id),
    sign: v && vf ? canSign(vf, b.report.signatory_ids, a.id, v.content_hash) : null,
    lock: v && vf ? canLock(vf, b.report.signatory_ids) : null,
    publish: v && vf ? canPublish(vf, a.id, today, b.report.annual_report_date) : null,
    hashIntact: vf ? vf.recomputedHash === vf.contentHash : null,
    today,
  }
}

export async function startReadThrough(sql: Sql, orgId: string, a: Actor, reportId: string) {
  const b = await loadBundle(sql, orgId, reportId)
  if (!canManage(b.report, a)) fail(403, 'forbidden')
  const d = await draftFacts(sql, orgId, b)
  gate(canStartReadThrough(d.facts))
  await tx(sql, [
    sql`SELECT nexus_guard(EXISTS(SELECT 1 FROM reports WHERE id = ${b.report.id} AND state = 'drafting' AND revision = ${b.report.revision}), 'conflict')`,
    sql`UPDATE reports SET state = 'in_review', revision = revision + 1, updated_at = now() WHERE id = ${b.report.id}`,
    auditQ(sql, orgId, a, 'report.read_through_started', b.report.id, { reading_hash: d.readingHash }),
  ])
}

export async function returnToDrafting(sql: Sql, orgId: string, a: Actor, reportId: string, note: string) {
  const r = await loadReport(sql, orgId, reportId)
  if (!r) return fail(404, 'not_found')
  if (!canManage(r, a)) fail(403, 'forbidden')
  if (r.state !== 'in_review') fail(409, 'illegal_transition')
  if (note.trim().length < 2) fail(422, 'reason_required')
  await tx(sql, [
    sql`SELECT nexus_guard(EXISTS(SELECT 1 FROM reports WHERE id = ${r.id} AND state = 'in_review'), 'conflict')`,
    sql`UPDATE reports SET state = 'drafting', revision = revision + 1, updated_at = now() WHERE id = ${r.id}`,
    auditQ(sql, orgId, a, 'report.returned_to_drafting', r.id, { note: note.trim() }),
  ])
}

export async function markRead(sql: Sql, orgId: string, a: Actor, reportId: string, readingHash: string) {
  const b = await loadBundle(sql, orgId, reportId)
  if (!canSeeDrafts(a) && !b.sections.some((s) => s.owner_id === a.id)) fail(403, 'forbidden')
  if (b.report.state !== 'drafting' && b.report.state !== 'in_review') fail(409, 'report_frozen')
  const d = await draftFacts(sql, orgId, b)
  if (d.readingHash !== readingHash)
    fail(409, 'content_changed', 'The report changed since you opened it. Read the current version.')
  await tx(sql, [
    sql`INSERT INTO report_read_receipts (report_id, user_id, content_hash) VALUES (${b.report.id}, ${a.id}, ${readingHash}) ON CONFLICT DO NOTHING`,
    auditQ(sql, orgId, a, 'report.read', b.report.id, { reading_hash: readingHash }),
  ])
}

export async function freeze(
  sql: Sql,
  orgId: string,
  a: Actor,
  reportId: string,
): Promise<{ versionId: string; label: string; contentHash: string }> {
  const b = await loadBundle(sql, orgId, reportId)
  if (!canManage(b.report, a)) fail(403, 'forbidden')
  const d = await draftFacts(sql, orgId, b)
  gate(canFreeze(d.facts, a.id))
  const rcRows =
    (await sql`SELECT COALESCE(MAX(rc), 0)::int AS rc FROM report_versions WHERE report_id = ${b.report.id} AND major = 1 AND minor = 0`) as Array<{
      rc: number
    }>
  const rc = firstRow(rcRows, 'MAX(rc) of report_versions').rc + 1
  const contentHash = contentHashOf(d.content)
  const versionId = crypto.randomUUID()
  const label = versionLabel(1, 0, rc)
  await tx(sql, [
    sql`SELECT nexus_guard(EXISTS(SELECT 1 FROM reports WHERE id = ${b.report.id} AND state = 'in_review' AND revision = ${b.report.revision}), 'conflict')`,
    sql`INSERT INTO report_versions (id, report_id, org_id, major, minor, rc, state, snapshot, content_hash, frozen_by)
        VALUES (${versionId}, ${b.report.id}, ${orgId}, 1, 0, ${rc}, 'candidate', ${JSON.stringify(d.content)}::jsonb, ${contentHash}, ${a.id})`,
    sql`UPDATE reports SET state = 'pending_signoff', revision = revision + 1, updated_at = now() WHERE id = ${b.report.id}`,
    sql`UPDATE report_sections SET lock_user_id = NULL, lock_expires_at = NULL WHERE report_id = ${b.report.id}`,
    auditQ(sql, orgId, a, 'report.frozen', b.report.id, { version_id: versionId, label, content_hash: contentHash }),
  ])
  // The stored JSONB must hash to the same value (canonical JSON is key-order independent).
  const stored = (await sql`SELECT snapshot FROM report_versions WHERE id = ${versionId}`) as Array<{
    snapshot: unknown
  }>
  if (contentHashOf(firstRow(stored, 'frozen report_versions row').snapshot) !== contentHash)
    throw new Error('freeze: stored snapshot does not reproduce its hash')
  await appendChainRecord(sql, orgId, {
    record_type: 'report_frozen',
    reference_id: versionId,
    event_type: 'Report Frozen',
    facility_name: b.report.title,
    metadata: { report_id: b.report.id, label, content_hash: contentHash },
  })
  return { versionId, label, contentHash }
}

export async function withdraw(sql: Sql, orgId: string, a: Actor, reportId: string, reason: string) {
  const b = await loadBundle(sql, orgId, reportId)
  const v = openVersion(b)
  const isSignatory = b.report.signatory_ids.includes(a.id) && can(a, 'reports.signoff')
  if (!canManage(b.report, a) && !isSignatory) fail(403, 'forbidden')
  if (b.report.state !== 'pending_signoff' || !v || v.state !== 'candidate')
    fail(409, 'illegal_transition', 'Only a candidate awaiting sign-off can be withdrawn')
  if (reason.trim().length < 2) fail(422, 'reason_required', 'A reason is required')
  await tx(sql, [
    sql`SELECT nexus_guard(EXISTS(SELECT 1 FROM report_versions WHERE id = ${v.id} AND state = 'candidate'), 'conflict')`,
    sql`UPDATE report_versions SET state = 'withdrawn', withdrawn_by = ${a.id}, withdrawn_at = now(), withdraw_reason = ${reason.trim()} WHERE id = ${v.id}`,
    sql`UPDATE report_signatures SET voided_at = now(), void_reason = 'withdrawn' WHERE version_id = ${v.id} AND voided_at IS NULL`,
    sql`UPDATE reports SET state = 'in_review', revision = revision + 1, updated_at = now() WHERE id = ${b.report.id}`,
    auditQ(
      sql,
      orgId,
      a,
      isSignatory && !canManage(b.report, a) ? 'report.candidate_rejected' : 'report.candidate_withdrawn',
      b.report.id,
      { version_id: v.id, reason: reason.trim() },
    ),
  ])
  await appendChainRecord(sql, orgId, {
    record_type: 'report_withdrawn',
    reference_id: v.id,
    event_type: 'Report Withdrawn',
    facility_name: b.report.title,
    metadata: { report_id: b.report.id, content_hash: v.content_hash, reason: reason.trim() },
  })
}

export async function sign(
  sql: Sql,
  orgId: string,
  a: Actor,
  reportId: string,
  versionId: string,
  presentedHash: string,
  comment: string | null,
) {
  if (!can(a, 'reports.signoff')) fail(403, 'forbidden')
  const b = await loadBundle(sql, orgId, reportId)
  const v = b.versions.find((x) => x.id === versionId)
  if (!v) return fail(404, 'not_found', 'Version not found')
  gate(canSign(versionFacts(b, v), b.report.signatory_ids, a.id, presentedHash))
  await tx(sql, [
    sql`SELECT nexus_guard(EXISTS(SELECT 1 FROM report_versions WHERE id = ${v.id} AND state = 'candidate' AND content_hash = ${presentedHash}), 'conflict')`,
    sql`INSERT INTO report_signatures (version_id, report_id, org_id, signer_id, content_hash, comment)
        VALUES (${v.id}, ${b.report.id}, ${orgId}, ${a.id}, ${v.content_hash}, ${comment})`,
    auditQ(sql, orgId, a, 'report.signed', b.report.id, { version_id: v.id, content_hash: v.content_hash }),
  ])
  await appendChainRecord(sql, orgId, {
    record_type: 'report_signed',
    reference_id: v.id,
    event_type: 'Report Signed',
    facility_name: b.report.title,
    metadata: { report_id: b.report.id, signer: a.email, content_hash: v.content_hash },
  })
}

export async function recordResolution(
  sql: Sql,
  orgId: string,
  a: Actor,
  input: {
    reportId: string
    versionId: string
    meetingDate: string
    resolutionNo: string
    session: string | null
  },
) {
  const b = await loadBundle(sql, orgId, input.reportId)
  const isSignatory = b.report.signatory_ids.includes(a.id) && can(a, 'reports.signoff')
  if (!canManage(b.report, a) && !isSignatory) fail(403, 'forbidden')
  const v = b.versions.find((x) => x.id === input.versionId)
  if (!v) return fail(404, 'not_found')
  if (v.state !== 'candidate')
    fail(409, 'illegal_transition', 'The board resolution is recorded against a candidate awaiting sign-off')
  if (input.resolutionNo.trim().length === 0) fail(422, 'resolution_required')
  const tz = orgTimeZone(b.report.org_country)
  gate(
    validateBoardResolution(input.meetingDate, civilDate(v.frozen_at, tz), civilDate(new Date(), tz)),
    'invalid_resolution',
    422,
  )
  await tx(sql, [
    sql`SELECT nexus_guard(EXISTS(SELECT 1 FROM report_versions WHERE id = ${v.id} AND state = 'candidate'), 'conflict')`,
    sql`UPDATE report_versions SET board_meeting_date = ${input.meetingDate}, board_resolution_no = ${input.resolutionNo.trim()},
           board_session = ${input.session?.trim() || null}, board_recorded_by = ${a.id}, board_recorded_at = now()
        WHERE id = ${v.id}`,
    auditQ(sql, orgId, a, 'report.board_resolution_recorded', b.report.id, {
      version_id: v.id,
      meeting_date: input.meetingDate,
      resolution_no: input.resolutionNo.trim(),
      session: input.session,
    }),
  ])
}

export async function lock(sql: Sql, orgId: string, a: Actor, reportId: string): Promise<{ label: string }> {
  const b = await loadBundle(sql, orgId, reportId)
  if (!canManage(b.report, a)) fail(403, 'forbidden')
  const v = openVersion(b)
  if (!v) return fail(409, 'illegal_transition', 'No candidate to lock')
  gate(canLock(versionFacts(b, v), b.report.signatory_ids))
  const label = versionLabel(v.major, v.minor, null)
  await tx(sql, [
    sql`SELECT nexus_guard(EXISTS(SELECT 1 FROM report_versions WHERE id = ${v.id} AND state = 'candidate' AND content_hash = ${v.content_hash}), 'conflict')`,
    sql`UPDATE report_versions SET state = 'locked', locked_by = ${a.id}, locked_at = now() WHERE id = ${v.id}`,
    sql`UPDATE reports SET state = 'locked', revision = revision + 1, updated_at = now() WHERE id = ${b.report.id}`,
    auditQ(sql, orgId, a, 'report.locked', b.report.id, { version_id: v.id, label, content_hash: v.content_hash }),
  ])
  await appendChainRecord(sql, orgId, {
    record_type: 'report_locked',
    reference_id: v.id,
    event_type: 'Report Locked',
    facility_name: b.report.title,
    metadata: { report_id: b.report.id, label, content_hash: v.content_hash },
  })
  return { label }
}

/** Labels for a version row: the candidate label while frozen, `v1.0` once locked. */
export function labelOf(v: Pick<VersionRow, 'major' | 'minor' | 'rc' | 'state'>): string {
  return v.state === 'locked' || v.state === 'published' || v.state === 'superseded'
    ? versionLabel(v.major, v.minor, null)
    : versionLabel(v.major, v.minor, v.rc)
}

export { canPublish, civilDate, orgTimeZone }
