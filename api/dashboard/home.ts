import type { VercelRequest, VercelResponse } from '@vercel/node'
import { cors, verifyToken, loadPermissions, getDbForToken, type TokenWithPerms } from '../_auth.js'
import { getDb, RegionNotConfiguredError, type Sql } from '../_db.js'
import { resolveScope, type CollectionScope } from '../_collectionScope.js'
import { loadOrgSettings, resolveRequestLocale } from '../_orgSettings.js'
import { buildCalendar, todayIn, daysBetween } from '../_regCalendar.js'
import { computeSetupState } from '../_setup.js'
import { primaryRole } from '../../shared/access/index.js'
import {
  homePersona, ASSIGNMENT_STATUSES,
  type AssignmentStatus, type HomeResponse, type HomeItem, type HomeQueue, type HeatRow, type HomePeriod,
  type HomeDeadline, type HomeMine, type HomeProgress, type HomeAccess, type HomeChapter, type HomeSignature,
  type HomeSummary, type HomeAuditor, type HomeOperator, type OwnerOverdue, type HomeReportStatus,
} from '../../shared/home.js'

/**
 * GET /api/dashboard/home — the persona home for the signed-in user.
 *
 * Read-only. Every block is gated on a permission from the session
 * (shared/access) and every query is filtered on the token's org. "Mine"
 * blocks match the assignee; queues use the collection scope (entity subtree,
 * api/_collectionScope.ts) and exclude what the viewer prepared or submitted.
 * Platform operators get tenant counts only — never tenant data.
 */
const PLATFORM_ORG_ID = '00000000-0000-0000-0000-0000000a0000'
const DAY_MS = 86_400_000
const LIMIT = 25

type Row = Record<string, unknown>
const num = (v: unknown) => (v == null ? 0 : Number(v))
const str = (v: unknown) => (v == null ? null : String(v))
const isoDate = (v: unknown): string | null => {
  if (v == null) return null
  // node-postgres parses DATE as local midnight; read the local calendar day, not UTC.
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
  return String(v).slice(0, 10)
}
const isoTs = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString() : String(v))

function emptyCounts(): Record<AssignmentStatus, number> {
  return Object.fromEntries(ASSIGNMENT_STATUSES.map(s => [s, 0])) as Record<AssignmentStatus, number>
}

function toItem(r: Row, zh: boolean, today: string): HomeItem {
  const status = String(r.status) as AssignmentStatus
  const due = isoDate(r.due_date)
  const open = status === 'not_started' || status === 'in_progress' || status === 'rejected'
  return {
    id: String(r.id),
    frameworkId: String(r.framework_id),
    code: String(r.gri_code),
    label: String((zh && r.line_item_zh) || r.line_item),
    entityName: str(r.entity_name),
    status,
    dueDate: due,
    overdue: open && !!due && due < today,
    returnNote: status === 'rejected' ? str(r.comment) : null,
    returnedBy: status === 'rejected' ? str(r.returned_by_name) : null,
    assigneeName: str(r.assignee_name),
    ageHours: r.age_hours == null ? null : Math.max(0, Math.floor(Number(r.age_hours))),
    evidenceCount: num(r.evidence_count),
  }
}

/** Primary period: active → setup → locked, the user's framework first, nearest deadline. */
async function loadPeriod(sql: Sql, orgId: string, preferredFramework: string | null, today: string): Promise<HomePeriod | null> {
  const rows = await sql`
    SELECT id, label, year, framework_id, status, submission_deadline
      FROM reporting_periods
     WHERE org_id = ${orgId} AND status IN ('active', 'setup', 'locked')
     ORDER BY (framework_id = ${preferredFramework ?? ''}) DESC,
              CASE status WHEN 'active' THEN 0 WHEN 'setup' THEN 1 ELSE 2 END,
              submission_deadline ASC NULLS LAST, year DESC
     LIMIT 1
  ` as Row[]
  const p = rows[0]
  if (!p) return null
  const deadline = isoDate(p.submission_deadline)
  return {
    id: String(p.id),
    label: String(p.label),
    year: Number(p.year),
    frameworkId: String(p.framework_id),
    status: String(p.status),
    submissionDeadline: deadline,
    daysLeft: deadline ? daysBetween(today, deadline) : null,
  }
}

const ASSIGNMENT_COLUMNS = (sql: Sql) => sql`
  qa.id, qa.framework_id, qa.gri_code, qa.line_item, qa.status, qa.due_date, qa.comment,
  qa.assignee_name, qa.assignee_email, qa.assignee_user_id, qa.entity_id,
  (SELECT to_jsonb(qi) ->> 'line_item_zh' FROM questionnaire_item qi WHERE qi.id = qa.questionnaire_item_id) AS line_item_zh,
  (SELECT e.name FROM org_entities e WHERE e.id = qa.entity_id) AS entity_name,
  CASE WHEN jsonb_typeof(qa.evidence_ids) = 'array' THEN jsonb_array_length(qa.evidence_ids) ELSE 0 END AS evidence_count`

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res, req)
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const token = await verifyToken(req)
  if (!token) return res.status(401).json({ error: 'Unauthorized' })
  const t = await loadPermissions(token)
  if (!t) return res.status(401).json({ error: 'User not found' })

  try {
    const control = getDb()
    const isOperator = t.roleSlugs.has('platform_operator')
    const persona = homePersona({
      primaryRole: primaryRole(t.roleSlugs)?.slug ?? null,
      permissions: [...t.permissions],
      isPlatformOperator: isOperator,
    })

    // Platform operators live in the platform org: counts of tenants, nothing inside them.
    if (isOperator && t.org === PLATFORM_ORG_ID) {
      const locale = (await resolveRequestLocale(control, req, t)) === 'zh' ? 'zh' : 'en'
      const body: HomeResponse = {
        persona: 'operator', generatedAt: new Date().toISOString(), locale,
        period: null, deadlines: [], unreadNotifications: null,
        operator: await loadOperator(control),
      }
      return res.status(200).json(body)
    }

    if (!t.permissions.has('dashboard.view')) return res.status(403).json({ error: 'Forbidden', code: 'forbidden', required: ['dashboard.view'] })

    const sql = getDbForToken(t)
    const settings = await loadOrgSettings(sql, t.org)
    const localeRaw = await resolveRequestLocale(sql, req, t, settings)
    const zh = localeRaw === 'zh'
    const today = todayIn(settings.timezone ?? (settings.market === 'cn' ? 'Asia/Shanghai' : 'UTC'))

    const me = (await sql`SELECT preferred_framework_id FROM users WHERE id = ${t.sub}` as Row[])[0]
    const period = await loadPeriod(sql, t.org, str(me?.preferred_framework_id), today)
    const yearPeriodIds = period
      ? (await sql`SELECT id FROM reporting_periods WHERE org_id = ${t.org} AND year = ${period.year}` as Row[]).map(r => String(r.id))
      : null

    const deadlines: HomeDeadline[] = []
    if (period?.submissionDeadline) {
      deadlines.push({ kind: 'internal', title: null, date: period.submissionDeadline, daysLeft: period.daysLeft ?? 0 })
    }
    const exchange = await loadExchangeDeadline(sql, t.org, settings, localeRaw, today, period?.year ?? null)
    if (exchange) deadlines.push(exchange)

    const body: HomeResponse = {
      persona,
      generatedAt: new Date().toISOString(),
      locale: zh ? 'zh' : 'en',
      period,
      deadlines,
      unreadNotifications: await countUnread(sql, t),
    }

    const has = (p: string) => t.permissions.has(p)
    const needsScope = has('workflow.review') || has('workflow.approve') || has('admin.assignments') || has('reports.publish')
    const scope = needsScope ? await resolveScope(sql, t.org, { id: t.sub, email: t.email }, t.roleSlugs) : null
    const yearFilter = yearPeriodIds

    if (has('mytasks.view') && (has('data.enter') || has('data.upload'))) {
      body.mine = await loadMine(sql, t, yearFilter, zh, today)
    }
    if (scope && has('workflow.review')) body.review = await loadQueue(sql, t, scope, 'review', yearFilter, zh, today)
    if (scope && has('workflow.approve')) body.approval = await loadQueue(sql, t, scope, 'approval', yearFilter, zh, today)
    if (scope && (has('reports.publish') || has('admin.assignments'))) {
      body.progress = await loadProgress(sql, t, scope, yearFilter, today)
    }
    if (has('admin.users')) body.access = await loadAccess(sql, t.org)
    if (has('admin.org')) {
      const s = await computeSetupState(sql, t.org)
      if (s) body.setup = { completed: s.completed, total: s.total, readyForKickoff: s.readyForKickoff, kickoffAt: s.kickoffAt, steps: s.steps.map(x => ({ key: x.key, done: x.done })) }
    }
    if (has('reports.author')) body.chapters = await loadChapters(sql, t, period, today)
    if (has('reports.signoff')) body.signatures = await loadSignatures(sql, t)
    if (has('reports.view')) body.summary = await loadSummary(sql, t.org, period, yearFilter, today)
    if (has('audit.view') && (persona === 'auditor' || persona === 'board' || persona === 'viewer')) {
      body.auditor = await loadAuditor(sql, t.org, yearFilter)
    }

    res.setHeader('Cache-Control', 'private, no-store')
    return res.status(200).json(body)
  } catch (err) {
    if (err instanceof RegionNotConfiguredError) {
      return res.status(503).json({ error: 'This organisation’s data region is not available on this deployment.', code: 'region_unavailable' })
    }
    // eslint-disable-next-line no-console
    console.error('[dashboard/home]', err instanceof Error ? err.message : err)
    return res.status(500).json({ error: 'Could not load your home page.', code: 'home_failed' })
  }
}

async function countUnread(sql: Sql, t: TokenWithPerms): Promise<number> {
  const email = (t.email || '').toLowerCase()
  const rows = await sql`
    SELECT COUNT(*)::int AS n FROM notifications
     WHERE org_id = ${t.org} AND read_at IS NULL
       AND (recipient_user_id::text = ${t.sub} OR (${email} <> '' AND lower(recipient_email) = ${email}))
  ` as Row[]
  return num(rows[0]?.n)
}

async function loadExchangeDeadline(
  sql: Sql, orgId: string,
  settings: { fiscal_year_end: string | null; listing_venues: string[] | null; market: string },
  locale: 'en' | 'zh' | string, today: string, year: number | null,
): Promise<HomeDeadline | null> {
  const enabled = (await sql`
    SELECT framework_id FROM org_framework_enablement WHERE org_id = ${orgId} AND enabled = true
  ` as Row[]).map(r => String(r.framework_id))
  const items = buildCalendar({
    locale: locale === 'zh' ? 'zh' : 'en',
    today,
    fiscalYearEnd: settings.fiscal_year_end ?? '12-31',
    enabledFrameworks: enabled,
    listingVenues: settings.listing_venues,
    fiscalYear: year,
  })
  const next = items
    .filter(i => i.highlighted && i.kind === 'mandatory' && i.due_date && i.days_until != null)
    .sort((a, b) => (a.due_date! < b.due_date! ? -1 : 1))[0]
  return next ? { kind: 'exchange', title: next.title, date: next.due_date!, daysLeft: next.days_until! } : null
}

function periodClause(sql: Sql, yearPeriodIds: string[] | null) {
  if (!yearPeriodIds) return sql`TRUE`
  return sql`(qa.period_id IS NULL OR qa.period_id = ANY(${yearPeriodIds}::uuid[]))`
}

async function loadMine(sql: Sql, t: TokenWithPerms, yearPeriodIds: string[] | null, zh: boolean, today: string): Promise<HomeMine> {
  const email = (t.email || '').toLowerCase()
  const rows = await sql`
    SELECT ${ASSIGNMENT_COLUMNS(sql)},
           (SELECT u.name FROM users u WHERE u.id::text = qa.last_transition ->> 'by') AS returned_by_name
      FROM question_assignments qa
     WHERE qa.org_id = ${t.org}
       AND (qa.assignee_user_id = ${t.sub}::uuid OR (${email} <> '' AND lower(qa.assignee_email) = ${email}))
       AND ${periodClause(sql, yearPeriodIds)}
  ` as Row[]
  const items = rows.map(r => toItem(r, zh, today))
  const weekEnd = new Date(Date.parse(`${today}T00:00:00Z`) + 7 * DAY_MS).toISOString().slice(0, 10)
  const open = items.filter(i => i.status === 'not_started' || i.status === 'in_progress' || i.status === 'rejected')
  const rank = (i: HomeItem) => (i.status === 'rejected' ? 0 : i.overdue ? 1 : 2)
  open.sort((a, b) => rank(a) - rank(b) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.code.localeCompare(b.code))
  return {
    counts: {
      open: open.length,
      returned: items.filter(i => i.status === 'rejected').length,
      overdue: open.filter(i => i.overdue).length,
      dueThisWeek: open.filter(i => i.dueDate && i.dueDate >= today && i.dueDate <= weekEnd).length,
      awaitingReview: items.filter(i => i.status === 'submitted' || i.status === 'reviewed').length,
      approved: items.filter(i => i.status === 'approved').length,
      total: items.length,
    },
    items: open.slice(0, LIMIT),
  }
}

async function loadQueue(
  sql: Sql, t: TokenWithPerms, scope: CollectionScope, stage: 'review' | 'approval',
  yearPeriodIds: string[] | null, zh: boolean, today: string,
): Promise<HomeQueue> {
  const email = (t.email || '').toLowerCase()
  const statuses = stage === 'review' ? ['submitted'] : ['reviewed']
  const entityIds = [...scope.entityIds]
  const rows = await sql`
    SELECT ${ASSIGNMENT_COLUMNS(sql)},
           EXTRACT(EPOCH FROM (now() - COALESCE(
             CASE WHEN ${stage === 'review'}::boolean THEN qa.submitted_at ELSE qa.reviewed_at END,
             qa.last_updated, qa.assigned_at))) / 3600 AS age_hours,
           (qa.prepared_by = ${t.sub}::uuid OR qa.submitted_by = ${t.sub}::uuid
             OR qa.assignee_user_id = ${t.sub}::uuid
             OR (${email} <> '' AND lower(qa.assignee_email) = ${email})) AS own
      FROM question_assignments qa
     WHERE qa.org_id = ${t.org}
       AND qa.status = ANY(${statuses}::text[])
       AND ${periodClause(sql, yearPeriodIds)}
       AND (
         ${scope.orgWide}::boolean
         OR qa.entity_id = ANY(${entityIds}::uuid[])
         OR qa.reviewer_user_id = ${t.sub}::uuid
         OR qa.approver_user_id = ${t.sub}::uuid
       )
       AND (
         CASE WHEN ${stage === 'review'}::boolean
              THEN qa.reviewer_user_id IS NULL OR qa.reviewer_user_id = ${t.sub}::uuid
              ELSE qa.approver_user_id IS NULL OR qa.approver_user_id = ${t.sub}::uuid END
       )
  ` as Row[]
  const own = rows.filter(r => r.own === true).length
  const items = rows.filter(r => r.own !== true).map(r => toItem(r, zh, today))
  items.sort((a, b) => (b.ageHours ?? 0) - (a.ageHours ?? 0))
  const buckets = { under2d: 0, d2to7: 0, over7d: 0 }
  for (const i of items) {
    const h = i.ageHours ?? 0
    if (h < 48) buckets.under2d++
    else if (h <= 168) buckets.d2to7++
    else buckets.over7d++
  }
  return { stage, count: items.length, excludedOwn: own, ageBuckets: buckets, items: items.slice(0, LIMIT) }
}

async function loadProgress(
  sql: Sql, t: TokenWithPerms, scope: CollectionScope, yearPeriodIds: string[] | null, today: string,
): Promise<HomeProgress> {
  const entityIds = [...scope.entityIds]
  const rows = await sql`
    SELECT qa.id, qa.framework_id, qa.status, qa.due_date, qa.entity_id,
           qa.assignee_user_id, lower(qa.assignee_email) AS assignee_email, qa.assignee_name,
           e.name AS entity_name, e.type AS entity_type, e.parent_id AS entity_parent,
           (SELECT max(r.created_at) FROM assignment_reminders r WHERE r.assignment_id = qa.id AND r.kind = 'chase') AS last_chased_at
      FROM question_assignments qa
      LEFT JOIN org_entities e ON e.id = qa.entity_id AND e.org_id = qa.org_id
     WHERE qa.org_id = ${t.org}
       AND ${periodClause(sql, yearPeriodIds)}
       AND (${scope.orgWide}::boolean OR qa.entity_id = ANY(${entityIds}::uuid[]))
  ` as Row[]

  const fw = new Map<string, HeatRow>()
  const ent = new Map<string, HeatRow & { order: number }>()
  const owners = new Map<string, OwnerOverdue>()
  const typeOrder: Record<string, number> = { group: 0, business_unit: 1, subsidiary: 2, plant: 3, office: 3 }
  for (const r of rows) {
    const status = String(r.status) as AssignmentStatus
    const due = isoDate(r.due_date)
    const open = status === 'not_started' || status === 'in_progress' || status === 'rejected'
    const overdue = open && !!due && due < today
    const fwKey = String(r.framework_id)
    const f = fw.get(fwKey) ?? { key: fwKey, label: fwKey, counts: emptyCounts(), overdue: 0, total: 0 }
    f.counts[status] = (f.counts[status] ?? 0) + 1; f.total++; if (overdue) f.overdue++
    fw.set(fwKey, f)
    const eKey = str(r.entity_id) ?? 'none'
    const e = ent.get(eKey) ?? { key: eKey, label: str(r.entity_name) ?? '', counts: emptyCounts(), overdue: 0, total: 0, order: typeOrder[String(r.entity_type)] ?? 4 }
    e.counts[status] = (e.counts[status] ?? 0) + 1; e.total++; if (overdue) e.overdue++
    ent.set(eKey, e)
    if (overdue) {
      const oKey = String(r.assignee_user_id ?? r.assignee_email)
      const o = owners.get(oKey) ?? { userId: str(r.assignee_user_id), email: String(r.assignee_email ?? ''), name: String(r.assignee_name ?? r.assignee_email ?? ''), count: 0, oldestDue: due!, assignmentIds: [], lastChasedAt: null }
      o.count++
      if (due! < o.oldestDue) o.oldestDue = due!
      if (o.assignmentIds.length < 50) o.assignmentIds.push(String(r.id))
      const chased = isoTs(r.last_chased_at)
      if (chased && (!o.lastChasedAt || chased > o.lastChasedAt)) o.lastChasedAt = chased
      owners.set(oKey, o)
    }
  }
  return {
    orgWide: scope.orgWide,
    byFramework: [...fw.values()].sort((a, b) => b.total - a.total),
    byEntity: [...ent.values()].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label)).map(({ order: _o, ...r }) => r).slice(0, 40),
    overdueByOwner: [...owners.values()].sort((a, b) => b.count - a.count || a.oldestDue.localeCompare(b.oldestDue)).slice(0, 15),
  }
}

async function loadAccess(sql: Sql, orgId: string): Promise<HomeAccess> {
  const [users, admins, invites, unassigned, entities, frameworks] = await Promise.all([
    sql`
      SELECT COUNT(*)::int AS total,
             COUNT(*) FILTER (WHERE u.is_active IS NOT FALSE)::int AS active,
             COUNT(*) FILTER (WHERE u.is_active = false)::int AS inactive,
             COUNT(*) FILTER (WHERE u.is_active IS NOT FALSE
               AND NOT EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id AND r.org_id = u.org_id WHERE ur.user_id = u.id))::int AS without_role
        FROM users u WHERE u.org_id = ${orgId}
    ` as Promise<Row[]>,
    sql`
      SELECT COUNT(DISTINCT u.id)::int AS n
        FROM users u
        JOIN user_roles ur ON ur.user_id = u.id
        JOIN roles r ON r.id = ur.role_id AND r.org_id = u.org_id
        JOIN role_permissions rp ON rp.role_id = r.id
        JOIN permissions p ON p.id = rp.permission_id AND p.resource = 'admin' AND p.action = 'users'
       WHERE u.org_id = ${orgId} AND u.is_active IS NOT FALSE
    ` as Promise<Row[]>,
    sql`
      SELECT COUNT(*) FILTER (WHERE status = 'pending' AND expires_at > now())::int AS pending,
             COUNT(*) FILTER (WHERE status = 'expired' OR (status = 'pending' AND expires_at <= now()))::int AS expired
        FROM invitations WHERE org_id = ${orgId}
    ` as Promise<Row[]>,
    sql`
      SELECT COUNT(*)::int AS n
        FROM questionnaire_item qi
        JOIN org_framework_enablement ofe ON ofe.org_id = ${orgId} AND ofe.enabled = true AND ofe.framework_id = qi.framework_id
       WHERE NOT EXISTS (SELECT 1 FROM question_assignments qa WHERE qa.org_id = ${orgId} AND qa.questionnaire_item_id = qi.id)
    ` as Promise<Row[]>,
    sql`SELECT COUNT(*)::int AS n FROM org_entities WHERE org_id = ${orgId}` as Promise<Row[]>,
    sql`SELECT COUNT(*)::int AS n FROM org_framework_enablement WHERE org_id = ${orgId} AND enabled = true` as Promise<Row[]>,
  ])
  return {
    users: { total: num(users[0]?.total), active: num(users[0]?.active), inactive: num(users[0]?.inactive), withoutRole: num(users[0]?.without_role) },
    admins: num(admins[0]?.n),
    invites: { pending: num(invites[0]?.pending), expired: num(invites[0]?.expired) },
    unassignedItems: num(unassigned[0]?.n),
    entities: num(entities[0]?.n),
    enabledFrameworks: num(frameworks[0]?.n),
  }
}

async function loadChapters(sql: Sql, t: TokenWithPerms, period: HomePeriod | null, today: string): Promise<HomeChapter[]> {
  const rows = await sql`
    SELECT s.id, s.report_id, r.title AS report_title, s.number, s.title, s.status, s.due_date, s.stale, s.return_note,
           CASE WHEN s.owner_id = ${t.sub}::uuid THEN 'owner' ELSE 'reviewer' END AS role
      FROM report_sections s
      JOIN reports r ON r.id = s.report_id AND r.org_id = s.org_id
     WHERE s.org_id = ${t.org}
       AND r.state <> 'published'
       AND (${period?.id ?? null}::uuid IS NULL OR r.period_id IN (SELECT id FROM reporting_periods WHERE org_id = ${t.org} AND year = ${period?.year ?? 0}))
       AND (s.owner_id = ${t.sub}::uuid OR (s.reviewer_id = ${t.sub}::uuid AND s.status = 'in_review'))
     ORDER BY CASE s.status WHEN 'returned' THEN 0 WHEN 'in_review' THEN 1 WHEN 'drafting' THEN 2 WHEN 'not_started' THEN 3 ELSE 4 END,
              s.due_date ASC NULLS LAST, s.position ASC
     LIMIT ${LIMIT}
  ` as Row[]
  return rows.map(r => {
    const due = isoDate(r.due_date)
    const status = String(r.status) as HomeChapter['status']
    return {
      id: String(r.id), reportId: String(r.report_id), reportTitle: String(r.report_title),
      number: String(r.number), title: String(r.title), status,
      dueDate: due, overdue: status !== 'final' && !!due && due < today,
      stale: r.stale === true, returnNote: status === 'returned' ? str(r.return_note) : null,
      role: r.role === 'owner' ? 'owner' : 'reviewer',
    }
  })
}

async function loadSignatures(sql: Sql, t: TokenWithPerms): Promise<HomeSignature[]> {
  const rows = await sql`
    SELECT r.id AS report_id, r.title, v.id AS version_id, v.major, v.minor, v.rc, v.content_hash, v.frozen_at,
           COALESCE(array_length(r.signatory_ids, 1), 0) AS required,
           (SELECT COUNT(*)::int FROM report_signatures s WHERE s.version_id = v.id AND s.voided_at IS NULL) AS signed,
           EXISTS (SELECT 1 FROM report_signatures s WHERE s.version_id = v.id AND s.signer_id = ${t.sub}::uuid AND s.voided_at IS NULL) AS signed_by_me
      FROM report_versions v
      JOIN reports r ON r.id = v.report_id AND r.org_id = v.org_id
     WHERE v.org_id = ${t.org} AND v.state = 'candidate'
       AND ${t.sub}::uuid = ANY(r.signatory_ids)
     ORDER BY signed_by_me ASC, v.frozen_at ASC
     LIMIT ${LIMIT}
  ` as Row[]
  return rows.map(r => ({
    reportId: String(r.report_id), reportTitle: String(r.title), versionId: String(r.version_id),
    versionLabel: `v${num(r.major)}.${num(r.minor)}-rc${num(r.rc)}`,
    contentHash: String(r.content_hash), frozenAt: isoTs(r.frozen_at)!,
    signed: num(r.signed), required: num(r.required), signedByMe: r.signed_by_me === true,
  }))
}

async function loadSummary(sql: Sql, orgId: string, period: HomePeriod | null, yearPeriodIds: string[] | null, today: string): Promise<HomeSummary> {
  const counts = (await sql`
    SELECT COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE qa.status = 'approved')::int AS approved,
           COUNT(*) FILTER (WHERE qa.status IN ('submitted', 'reviewed'))::int AS in_review,
           COUNT(*) FILTER (WHERE qa.status IN ('not_started', 'in_progress', 'rejected'))::int AS open,
           COUNT(*) FILTER (WHERE qa.status IN ('not_started', 'in_progress', 'rejected') AND qa.due_date < ${today}::date)::int AS overdue
      FROM question_assignments qa
     WHERE qa.org_id = ${orgId} AND ${periodClause(sql, yearPeriodIds)}
  ` as Row[])[0] ?? {}

  let report: HomeReportStatus | null = null
  if (yearPeriodIds && yearPeriodIds.length > 0) {
    const r = (await sql`
      SELECT r.id, r.title, r.state, COALESCE(array_length(r.signatory_ids, 1), 0) AS required,
             (SELECT COUNT(*)::int FROM report_sections s WHERE s.report_id = r.id) AS total,
             (SELECT COUNT(*)::int FROM report_sections s WHERE s.report_id = r.id AND s.status = 'final') AS final,
             (SELECT COUNT(*)::int FROM report_sections s WHERE s.report_id = r.id AND s.status = 'in_review') AS in_review,
             (SELECT COUNT(*)::int FROM report_sections s WHERE s.report_id = r.id AND s.status = 'returned') AS returned,
             (SELECT COUNT(*)::int FROM report_sections s WHERE s.report_id = r.id AND s.stale) AS stale,
             (SELECT COUNT(*)::int FROM report_signatures sg JOIN report_versions v ON v.id = sg.version_id
               WHERE v.report_id = r.id AND v.state IN ('candidate', 'locked') AND sg.voided_at IS NULL) AS signed,
             EXISTS (SELECT 1 FROM report_versions v WHERE v.report_id = r.id AND v.state IN ('candidate', 'locked')) AS has_candidate
        FROM reports r
       WHERE r.org_id = ${orgId} AND r.period_id = ANY(${yearPeriodIds}::uuid[])
       ORDER BY (r.period_id = ${period?.id ?? null}::uuid) DESC NULLS LAST, r.updated_at DESC
       LIMIT 1
    ` as Row[])[0]
    if (r) {
      report = {
        reportId: String(r.id), title: String(r.title), state: String(r.state),
        sections: { total: num(r.total), final: num(r.final), inReview: num(r.in_review), returned: num(r.returned), stale: num(r.stale) },
        signatures: r.has_candidate === true ? { required: num(r.required), signed: num(r.signed) } : null,
      }
    }
  }

  const pub = (await sql`
    SELECT version, published_at, verification_token FROM report_artifacts
     WHERE org_id = ${orgId} AND published_at IS NOT NULL
     ORDER BY published_at DESC LIMIT 1
  ` as Row[])[0]

  return {
    year: period?.year ?? null,
    assignments: { total: num(counts.total), approved: num(counts.approved), inReview: num(counts.in_review), open: num(counts.open), overdue: num(counts.overdue) },
    report,
    lastPublished: pub ? { version: num(pub.version), publishedAt: isoTs(pub.published_at)!, verificationToken: str(pub.verification_token) } : null,
  }
}

async function loadAuditor(sql: Sql, orgId: string, yearPeriodIds: string[] | null): Promise<HomeAuditor> {
  const [ev, pub, ar] = await Promise.all([
    sql`
      SELECT COUNT(*)::int AS approved,
             COUNT(*) FILTER (WHERE jsonb_typeof(qa.evidence_ids) = 'array' AND jsonb_array_length(qa.evidence_ids) > 0)::int AS with_evidence
        FROM question_assignments qa
       WHERE qa.org_id = ${orgId} AND qa.status = 'approved' AND ${periodClause(sql, yearPeriodIds)}
    ` as Promise<Row[]>,
    sql`
      SELECT ra.id, ra.version, ra.framework_id, ra.published_at, ra.verification_token, ar.status AS assurance_status
        FROM report_artifacts ra
        LEFT JOIN assurance_requests ar ON ar.id = ra.assurance_request_id
       WHERE ra.org_id = ${orgId} AND ra.published_at IS NOT NULL
       ORDER BY ra.published_at DESC LIMIT 5
    ` as Promise<Row[]>,
    sql`
      SELECT COUNT(*)::int AS n FROM assurance_requests
       WHERE org_id = ${orgId} AND status = 'pending'
    ` as Promise<Row[]>,
  ])
  return {
    approved: num(ev[0]?.approved),
    approvedWithEvidence: num(ev[0]?.with_evidence),
    published: pub.map(p => ({
      id: String(p.id), version: num(p.version), frameworkId: String(p.framework_id),
      publishedAt: isoTs(p.published_at)!, verificationToken: str(p.verification_token), assuranceStatus: str(p.assurance_status),
    })),
    assuranceOpen: num(ar[0]?.n),
  }
}

async function loadOperator(sql: Sql): Promise<HomeOperator> {
  const rows = await sql`
    SELECT COALESCE(region, 'us') AS region, COALESCE(to_jsonb(o)->>'status', 'active') AS status, COUNT(*)::int AS n
      FROM organisations o
     WHERE COALESCE(to_jsonb(o)->>'kind', 'tenant') = 'tenant'
     GROUP BY 1, 2
  ` as Row[]
  const byRegion: Record<string, number> = {}
  let total = 0, active = 0, suspended = 0
  for (const r of rows) {
    const n = num(r.n)
    total += n
    if (r.status === 'suspended') suspended += n
    else active += n
    byRegion[String(r.region)] = (byRegion[String(r.region)] ?? 0) + n
  }
  return { tenants: { total, active, suspended, byRegion } }
}
