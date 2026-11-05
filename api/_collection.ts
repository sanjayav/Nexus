/**
 * Collection workflow — the ONE pipeline (M5, M6, M8).
 *
 *   contributor submits → named reviewer / in-scope reviewer reviews →
 *   named approver / in-scope approver approves → assignment_approvals row
 *   (content-hashed) that reports cite (api/_approvedValues.ts).
 *
 * Called from /api/org (actions add-assignment, bulk-add-assignments,
 * update-assignment, remove-assignment, chase-assignment; views assignments,
 * my-assignments). Every mutation is validated (zod), authorised from
 * shared/access + entity scope, tenant-scoped, audited and atomic (one
 * statement with data-modifying CTEs: state change + approval + audit row).
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { z } from 'zod'
import type { Sql } from './_db.js'
import { loadPermissions, type TokenPayload, type TokenWithPerms } from './_auth.js'
import { auditIp } from './_audit.js'
import { notify } from './_notify.js'
import { appendChainRecord } from './_hashChain.js'
import { ensureOwned } from './_ownership.js'
import { resolveScope, entityInScope, type CollectionScope } from './_collectionScope.js'
import { SYSTEM_ROLES } from '../shared/access/roles.js'
import {
  decideTransition, canEditData, DATA_FIELDS,
  type AssignmentFacts, type LastTransition, type Actor,
} from '../shared/workflow/assignmentFsm.js'

export interface Ctx {
  req: VercelRequest
  res: VercelResponse
  sql: Sql
  token: TokenPayload
}

const guid = z.guid()
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isUuid = (x: unknown): x is string => typeof x === 'string' && UUID_RE.test(x)
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD')
const ENTRY_MODES = ['Manual', 'Calculator'] as const

/** Roles whose data scope is the whole tenant (shared/access). */
const ORG_WIDE_SLUGS = Object.values(SYSTEM_ROLES).filter(r => r.scope === 'tenant' && r.dataScope === 'org').map(r => r.slug)

// ── Wire shape ────────────────────────────────────────────────────────────

const COLUMNS = `
  qa.id, qa.framework_id, qa.questionnaire_item_id AS question_id, qa.gri_code, qa.line_item,
  (SELECT to_jsonb(qi) ->> 'line_item_zh' FROM questionnaire_item qi WHERE qi.id = qa.questionnaire_item_id) AS line_item_zh,
  qa.unit, qa.entity_id, qa.assignee_email, qa.assignee_name, qa.assignee_user_id,
  qa.entry_modes, qa.used_mode, qa.due_date::text AS due_date, qa.status, qa.value, qa.comment, qa.evidence_ids,
  qa.response_type, qa.narrative_body, qa.period_id, qa.disclosure_position, qa.formula,
  qa.assigned_by, qa.assigned_at, qa.last_updated,
  qa.reviewer_user_id, ru.name AS reviewer_name, ru.email AS reviewer_email,
  qa.approver_user_id, au.name AS approver_name, au.email AS approver_email,
  qa.owning_department, qa.row_version,
  qa.prepared_by, qa.submitted_by, qa.submitted_at, qa.reviewed_by, qa.reviewed_at, qa.approved_by, qa.approved_at,
  qa.last_transition,
  ap.id AS approval_id, ap.content_hash AS approval_hash,
  (qa.due_date IS NOT NULL AND qa.due_date < CURRENT_DATE AND qa.status IN ('not_started','in_progress','rejected')) AS is_overdue`

const FROM = `
  FROM question_assignments qa
  LEFT JOIN users ru ON ru.id = qa.reviewer_user_id
  LEFT JOIN users au ON au.id = qa.approver_user_id
  LEFT JOIN assignment_approvals ap ON ap.assignment_id = qa.id AND ap.superseded_at IS NULL`

type Row = Record<string, unknown> & {
  id: string; status: string; entity_id: string | null; assignee_user_id: string | null; assignee_email: string
  prepared_by: string | null; submitted_by: string | null; last_transition: LastTransition | null
  reviewer_user_id: string | null; approver_user_id: string | null; row_version: number
}

function factsOf(r: Row): AssignmentFacts {
  return {
    status: r.status as AssignmentFacts['status'],
    assigneeUserId: r.assignee_user_id,
    assigneeEmail: r.assignee_email,
    preparedBy: r.prepared_by,
    submittedBy: r.submitted_by,
    lastTransition: r.last_transition,
    reviewerUserId: r.reviewer_user_id,
    approverUserId: r.approver_user_id,
  }
}

/** Strip internals and add what the caller may do (the SPA hides what the server would refuse). */
function present(r: Row, actor: Actor | null, scope: CollectionScope | null) {
  const { prepared_by: _p, submitted_by: _s, last_transition: _l, ...rest } = r
  void _p; void _s; void _l
  let canReview = false
  let canApprove = false
  let canEdit = false
  if (actor && scope) {
    const a = { ...actor, inScope: entityInScope(scope, r.entity_id) }
    const f = factsOf(r)
    const ok = (to: string) => decideTransition(f, to, a, { reason: 'x' }).ok
    if (r.status === 'submitted') canReview = ok('reviewed')
    if (r.status === 'reviewed') canApprove = ok('approved')
    if (r.status === 'submitted' && !canReview) canApprove = ok('approved')
    canEdit = canEditData(f, a).ok
  }
  return { ...rest, row_version: Number(r.row_version), can_review: canReview, can_approve: canApprove, can_edit: canEdit }
}

async function actorFor(token: TokenPayload): Promise<{ loaded: TokenWithPerms; actor: Actor } | null> {
  if (!isUuid(token.sub)) return null
  const loaded = await loadPermissions(token)
  if (!loaded) return null
  return { loaded, actor: { userId: token.sub, email: token.email || '', permissions: loaded.permissions } }
}

async function loadRow(sql: Sql, orgId: string, id: string): Promise<Row | null> {
  const rows = await sql.query(`SELECT ${COLUMNS} ${FROM} WHERE qa.id = $1 AND qa.org_id = $2`, [id, orgId]) as Row[]
  return rows[0] ?? null
}

// ── Views ─────────────────────────────────────────────────────────────────

/** ?view=assignments — every assignment the caller's scope covers (M5). */
export async function listAssignments(ctx: Ctx, opts: { mine?: boolean; overdueOnly?: boolean } = {}) {
  const { sql, token, res } = ctx
  const orgId = token.org
  const who = await actorFor(token)
  // API keys (no user) read the tenant; users read their scope.
  const scope: CollectionScope = who
    ? await resolveScope(sql, orgId, { id: token.sub, email: token.email }, who.loaded.roleSlugs)
    : { orgWide: true, entityIds: new Set() }
  const me = who ? token.sub : null
  const email = (token.email || '').toLowerCase()
  const rows = await sql.query(`SELECT ${COLUMNS} ${FROM}
    WHERE qa.org_id = $1
      AND (
        ($2::boolean AND (qa.assignee_user_id = $4::uuid OR lower(qa.assignee_email) = $5))
        OR (NOT $2::boolean AND ($3::boolean OR qa.entity_id = ANY($6::uuid[])
             OR qa.assignee_user_id = $4::uuid OR lower(qa.assignee_email) = $5
             OR qa.reviewer_user_id = $4::uuid OR qa.approver_user_id = $4::uuid))
      )
      AND (NOT $7::boolean OR (qa.due_date IS NOT NULL AND qa.due_date < CURRENT_DATE AND qa.status IN ('not_started','in_progress','rejected')))
    ORDER BY
      CASE WHEN $2::boolean THEN (qa.due_date IS NOT NULL AND qa.due_date < CURRENT_DATE AND qa.status IN ('not_started','in_progress','rejected')) END DESC,
      CASE WHEN $2::boolean THEN qa.due_date END ASC NULLS LAST,
      qa.assigned_at DESC`,
  [orgId, !!opts.mine, scope.orgWide, me, email, [...scope.entityIds], !!opts.overdueOnly]) as Row[]
  return res.status(200).json(rows.map(r => present(r, who?.actor ?? null, scope)))
}

// ── Routing validation (M6) ───────────────────────────────────────────────

async function permissionsOf(sql: Sql, orgId: string, userId: string): Promise<Set<string>> {
  const rows = await sql`
    SELECT DISTINCT p.resource || '.' || p.action AS key
      FROM users u
      JOIN user_roles ur ON ur.user_id = u.id
      JOIN roles r ON r.id = ur.role_id AND r.org_id = u.org_id
      JOIN role_permissions rp ON rp.role_id = r.id
      JOIN permissions p ON p.id = rp.permission_id
     WHERE u.id = ${userId} AND u.org_id = ${orgId} AND u.is_active = true
  ` as Array<{ key: string }>
  return new Set(rows.map(r => r.key))
}

interface RoutingInput {
  assigneeUserId: string | null
  assigneeEmail: string
  reviewerId: string | null
  approverId: string | null
}
type Fail = { status: number; code: string; error: string }

/** Named reviewer/approver must be active org users with the right permission, and four distinct eyes. */
export async function validateRouting(sql: Sql, orgId: string, r: RoutingInput): Promise<Fail | null> {
  const ids = [r.reviewerId, r.approverId].filter((x): x is string => !!x)
  if (ids.length === 0) return null
  const users = await sql`
    SELECT id, lower(email) AS email FROM users WHERE org_id = ${orgId} AND is_active = true AND id = ANY(${ids}::uuid[])
  ` as Array<{ id: string; email: string }>
  if (users.length !== new Set(ids).size) return { status: 404, code: 'user_not_found', error: 'Reviewer or approver is not an active user of this organisation' }
  if (r.reviewerId && r.approverId && r.reviewerId === r.approverId) {
    return { status: 422, code: 'routing_conflict', error: 'The reviewer and the approver must be different people' }
  }
  const assigneeEmail = r.assigneeEmail.toLowerCase()
  for (const u of users) {
    if (u.id === r.assigneeUserId || u.email === assigneeEmail) {
      return { status: 422, code: 'sod_violation', error: 'The person who enters the data cannot also review or approve it' }
    }
  }
  if (r.reviewerId) {
    const p = await permissionsOf(sql, orgId, r.reviewerId)
    if (!p.has('workflow.review') && !p.has('workflow.approve')) {
      return { status: 422, code: 'routing_permission', error: 'The reviewer needs a role with review rights' }
    }
  }
  if (r.approverId) {
    const p = await permissionsOf(sql, orgId, r.approverId)
    if (!p.has('workflow.approve')) return { status: 422, code: 'routing_permission', error: 'The approver needs a role with approval rights' }
  }
  return null
}

/** Default due date = the period's data cut-off (数据截止日), else its submission deadline. */
async function periodFor(sql: Sql, orgId: string, frameworkId: string, periodId: string | null | undefined) {
  const rows = periodId
    ? await sql`SELECT id, status, data_cutoff::text AS cutoff, submission_deadline::text AS deadline FROM reporting_periods WHERE id = ${periodId} AND org_id = ${orgId}`
    : await sql`SELECT id, status, data_cutoff::text AS cutoff, submission_deadline::text AS deadline FROM reporting_periods
                 WHERE org_id = ${orgId} AND framework_id = ${frameworkId} AND status = 'active' ORDER BY year DESC LIMIT 1`
  const p = (rows as Array<{ id: string; status: string; cutoff: string | null; deadline: string | null }>)[0]
  return p ? { id: p.id, status: p.status, defaultDue: p.cutoff ?? p.deadline ?? null } : null
}

function bad(res: VercelResponse, e: unknown) {
  if (e instanceof z.ZodError) return res.status(400).json({ error: 'Invalid input', code: 'invalid_input', issues: e.issues })
  throw e
}

// ── add-assignment ────────────────────────────────────────────────────────

const addSchema = z.object({
  framework_id: z.string().min(1).max(120).default('gri'),
  question_id: guid,
  gri_code: z.string().min(1).max(120),
  line_item: z.string().min(1).max(2000),
  unit: z.string().max(80).nullable().optional(),
  entity_id: guid,
  assignee_email: z.string().email().max(320),
  assignee_name: z.string().max(200).optional(),
  assignee_user_id: guid.nullable().optional(),
  entry_modes: z.array(z.enum(ENTRY_MODES)).min(1).max(2).optional(),
  due_date: dateStr.nullable().optional(),
  response_type: z.enum(['numeric', 'narrative', 'table', 'file']).optional(),
  period_id: guid.nullable().optional(),
  reviewer_user_id: guid.nullable().optional(),
  approver_user_id: guid.nullable().optional(),
  owning_department: z.string().trim().max(120).nullable().optional(),
})

export async function addAssignment(ctx: Ctx, gate: TokenWithPerms) {
  const { req, res, sql } = ctx
  const orgId = gate.org
  let b: z.infer<typeof addSchema>
  try { b = addSchema.parse(req.body) } catch (e) { return bad(res, e) }
  if (!(await ensureOwned(sql, res, orgId, [
    ['org_entities', [b.entity_id]], ['users', [b.assignee_user_id, b.reviewer_user_id, b.approver_user_id]],
    ['reporting_periods', [b.period_id]],
  ]))) return
  const email = b.assignee_email.toLowerCase().trim()
  const routing = await validateRouting(sql, orgId, { assigneeUserId: b.assignee_user_id ?? null, assigneeEmail: email, reviewerId: b.reviewer_user_id ?? null, approverId: b.approver_user_id ?? null })
  if (routing) return res.status(routing.status).json(routing)
  const period = await periodFor(sql, orgId, b.framework_id, b.period_id)
  if (period && (period.status === 'locked' || period.status === 'published')) {
    return res.status(423).json({ error: `Reporting period is ${period.status}`, code: 'period_locked' })
  }
  const due = b.due_date !== undefined ? b.due_date : period?.defaultDue ?? null
  const rows = await sql`
    WITH ins AS (
      INSERT INTO question_assignments
        (org_id, framework_id, questionnaire_item_id, gri_code, line_item, unit,
         entity_id, assignee_email, assignee_name, assignee_user_id,
         entry_modes, due_date, assigned_by, response_type, period_id,
         reviewer_user_id, approver_user_id, owning_department)
      VALUES
        (${orgId}, ${b.framework_id}, ${b.question_id}, ${b.gri_code}, ${b.line_item}, ${b.unit ?? null},
         ${b.entity_id}, ${email}, ${b.assignee_name || email}, ${b.assignee_user_id ?? null},
         ${JSON.stringify(b.entry_modes ?? ['Manual'])}::jsonb, ${due}::date, ${gate.email}, ${b.response_type ?? 'numeric'}, ${period?.id ?? null},
         ${b.reviewer_user_id ?? null}, ${b.approver_user_id ?? null}, ${b.owning_department || null})
      RETURNING id, org_id
    ), aud AS (
      INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
      SELECT org_id, ${gate.sub}::uuid, 'assignment.create', 'assignment', id,
             ${JSON.stringify({ framework_id: b.framework_id, gri_code: b.gri_code, entity_id: b.entity_id, assignee_email: email, due_date: due, reviewer_user_id: b.reviewer_user_id ?? null, approver_user_id: b.approver_user_id ?? null, owning_department: b.owning_department ?? null })}::jsonb,
             ${auditIp(req)}
        FROM ins
      RETURNING id
    )
    SELECT id FROM ins
  ` as Array<{ id: string }>
  const row = await loadRow(sql, orgId, rows[0].id)
  await notify({
    orgId, userId: b.assignee_user_id ?? null, toEmail: email, kind: 'assignment_created',
    subject: `New assignment · ${b.gri_code}`, body: `${b.line_item} — due ${due || 'TBD'}`,
    message: {
      key: 'notify.assignment_created',
      params: { code: b.gri_code, item: b.line_item, due: due || '$t:common.tbd' },
      paramsByLocale: row?.line_item_zh ? { zh: { item: String(row.line_item_zh) } } : undefined,
    },
    route: '/my-tasks', relatedAssignmentId: rows[0].id,
  })
  await appendChainRecord(sql, orgId, {
    record_type: 'assignment_created', reference_id: rows[0].id, event_type: 'Submitted', facility_name: b.line_item,
    metadata: { gri_code: b.gri_code, assignee_email: email, entity_id: b.entity_id, framework_id: b.framework_id, actor: gate.email },
  }).catch(() => { /* chain is best-effort; audit_log row is authoritative */ })
  return res.status(201).json(present(row!, null, null))
}

// ── bulk-add-assignments ──────────────────────────────────────────────────

const bulkSchema = z.object({
  framework_id: z.string().min(1).max(120),
  entity_id: guid.optional(),
  filter: z.object({ sections: z.array(z.string().max(300)).max(200).optional(), gri_codes: z.array(z.string().max(120)).max(500).optional() }).optional(),
  assignee_email: z.string().email().max(320),
  assignee_name: z.string().min(1).max(200),
  due_date: dateStr.nullable().optional(),
  entry_modes: z.array(z.enum(ENTRY_MODES)).min(1).max(2).optional(),
  reviewer_user_id: guid.nullable().optional(),
  approver_user_id: guid.nullable().optional(),
  reviewer_email: z.string().email().max(320).optional(),
  approver_email: z.string().email().max(320).optional(),
  owning_department: z.string().trim().max(120).nullable().optional(),
})

export async function bulkAddAssignments(ctx: Ctx, gate: TokenWithPerms) {
  const { req, res, sql } = ctx
  const orgId = gate.org
  let b: z.infer<typeof bulkSchema>
  try { b = bulkSchema.parse(req.body) } catch (e) { return bad(res, e) }
  if (!(await ensureOwned(sql, res, orgId, [['org_entities', [b.entity_id]], ['users', [b.reviewer_user_id, b.approver_user_id]]]))) return

  const byEmail = async (email?: string) => {
    if (!email) return null
    const r = await sql`SELECT id FROM users WHERE lower(email) = ${email.toLowerCase().trim()} AND org_id = ${orgId} AND is_active = true LIMIT 1` as Array<{ id: string }>
    return r[0]?.id ?? null
  }
  const reviewerId = b.reviewer_user_id ?? await byEmail(b.reviewer_email)
  const approverId = b.approver_user_id ?? await byEmail(b.approver_email)
  if ((b.reviewer_email && !reviewerId) || (b.approver_email && !approverId)) {
    return res.status(404).json({ error: 'Reviewer or approver is not an active user of this organisation', code: 'user_not_found' })
  }
  const assigneeEmail = b.assignee_email.toLowerCase().trim()
  const assigneeRow = await sql`SELECT id FROM users WHERE lower(email) = ${assigneeEmail} AND org_id = ${orgId} LIMIT 1` as Array<{ id: string }>
  const assigneeId = assigneeRow[0]?.id ?? null
  const routing = await validateRouting(sql, orgId, { assigneeUserId: assigneeId, assigneeEmail, reviewerId, approverId })
  if (routing) return res.status(routing.status).json(routing)

  const sections = b.filter?.sections ?? []
  const codes = b.filter?.gri_codes ?? []
  const items = await sql`
    SELECT DISTINCT ON (gri_code, line_item) id, gri_code, line_item, unit
      FROM questionnaire_item
     WHERE framework_id = ${b.framework_id}
       AND (cardinality(${sections}::text[]) = 0 OR section = ANY(${sections}::text[]))
       AND (cardinality(${codes}::text[]) = 0 OR gri_code = ANY(${codes}::text[]))
     ORDER BY gri_code, line_item, id
  ` as Array<{ id: string; gri_code: string; line_item: string; unit: string | null }>
  if (items.length > 500) return res.status(400).json({ error: `Bulk-assign capped at 500 items per call; resolved ${items.length}. Narrow the filter.`, code: 'too_many' })
  if (items.length === 0) return res.status(200).json({ ok: true, totalCreated: 0, totalSkipped: 0, notificationSent: false })

  let entityId = b.entity_id ?? null
  if (!entityId) {
    const root = await sql`SELECT id FROM org_entities WHERE org_id = ${orgId} AND parent_id IS NULL ORDER BY created_at ASC LIMIT 1` as Array<{ id: string }>
    entityId = root[0]?.id ?? null
  }
  if (!entityId) return res.status(400).json({ error: 'entity_id required (and no root entity found to default to)', code: 'entity_required' })
  const period = await periodFor(sql, orgId, b.framework_id, null)
  const due = b.due_date !== undefined ? b.due_date : period?.defaultDue ?? null

  // One statement: skip existing (same item × entity × assignee), insert the rest, audit once.
  const ins = await sql`
    WITH src AS (
      SELECT * FROM jsonb_to_recordset(${JSON.stringify(items)}::jsonb) AS x(id uuid, gri_code text, line_item text, unit text)
    ), ins AS (
      INSERT INTO question_assignments
        (org_id, framework_id, questionnaire_item_id, gri_code, line_item, unit, entity_id,
         assignee_email, assignee_name, assignee_user_id, entry_modes, due_date, assigned_by, response_type, period_id,
         reviewer_user_id, approver_user_id, owning_department)
      SELECT ${orgId}, ${b.framework_id}, src.id, src.gri_code, src.line_item, src.unit, ${entityId},
             ${assigneeEmail}, ${b.assignee_name}, ${assigneeId}, ${JSON.stringify(b.entry_modes ?? ['Manual'])}::jsonb, ${due}::date,
             ${gate.email}, 'numeric', ${period?.id ?? null}, ${reviewerId}, ${approverId}, ${b.owning_department || null}
        FROM src
       WHERE NOT EXISTS (
         SELECT 1 FROM question_assignments q
          WHERE q.org_id = ${orgId} AND q.entity_id = ${entityId} AND q.questionnaire_item_id = src.id
            AND lower(q.assignee_email) = ${assigneeEmail})
      RETURNING id
    ), aud AS (
      INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
      SELECT ${orgId}, ${gate.sub}::uuid, 'assignment.bulk_create', 'assignment', NULL,
             jsonb_build_object('framework_id', ${b.framework_id}::text, 'entity_id', ${entityId}::text, 'assignee_email', ${assigneeEmail}::text,
                                'count', (SELECT count(*) FROM ins), 'due_date', ${due}::text,
                                'reviewer_user_id', ${reviewerId}::text, 'approver_user_id', ${approverId}::text),
             ${auditIp(req)}
       WHERE EXISTS (SELECT 1 FROM ins)
      RETURNING id
    )
    SELECT count(*)::int AS n FROM ins
  ` as Array<{ n: number }>
  const created = ins[0]?.n ?? 0
  let notificationSent = false
  if (created > 0) {
    await notify({
      orgId, userId: assigneeId, toEmail: assigneeEmail, kind: 'assignment_bulk_created',
      subject: `${created} ${b.framework_id.toUpperCase()} item${created === 1 ? '' : 's'} assigned to you`,
      body: `You've been assigned ${created} disclosures${due ? `, due ${due}` : ''}. Open My Tasks to start entering data.`,
      message: { key: 'notify.assignment_bulk_created', params: { count: created, framework: b.framework_id.toUpperCase(), due: due || null }, bodyVariant: due ? 'body_due' : 'body' },
      route: '/my-tasks',
    })
    notificationSent = true
  }
  return res.status(200).json({ ok: true, totalCreated: created, totalSkipped: items.length - created, notificationSent })
}

// ── update-assignment ─────────────────────────────────────────────────────

const STATUSES = ['not_started', 'in_progress', 'submitted', 'reviewed', 'approved', 'rejected'] as const
const patchSchema = z.object({
  status: z.enum(STATUSES).optional(),
  value: z.number().finite().nullable().optional(),
  unit: z.string().max(80).nullable().optional(),
  comment: z.string().max(4000).nullable().optional(),
  used_mode: z.enum(ENTRY_MODES).nullable().optional(),
  due_date: dateStr.nullable().optional(),
  narrative_body: z.string().max(200_000).nullable().optional(),
  evidence_ids: z.array(z.string().min(1).max(200)).max(100).optional(),
  entry_modes: z.array(z.enum(ENTRY_MODES)).min(1).max(2).optional(),
  formula: z.string().max(4000).nullable().optional(),
  reviewer_user_id: guid.nullable().optional(),
  approver_user_id: guid.nullable().optional(),
  owning_department: z.string().trim().max(120).nullable().optional(),
}).strict()
const updateSchema = z.object({
  id: guid,
  patch: patchSchema,
  expected_version: z.number().int().positive().optional(),
})

const ROUTING_FIELDS = ['due_date', 'reviewer_user_id', 'approver_user_id', 'owning_department'] as const

function ifMatch(req: VercelRequest): number | undefined {
  const raw = req.headers['if-match']
  const v = Array.isArray(raw) ? raw[0] : raw
  if (!v) return undefined
  const n = Number(String(v).replace(/^W\//, '').replace(/"/g, ''))
  return Number.isInteger(n) && n > 0 ? n : undefined
}

export async function updateAssignment(ctx: Ctx) {
  const { req, res, sql, token } = ctx
  const orgId = token.org
  const who = await actorFor(token)
  if (!who) return res.status(401).json({ error: 'User not found' })
  const { loaded, actor } = who
  let body: z.infer<typeof updateSchema>
  try { body = updateSchema.parse(req.body) } catch (e) { return bad(res, e) }
  const { id, patch } = body
  const expected = body.expected_version ?? ifMatch(req)

  const prior = await loadRow(sql, orgId, id)
  if (!prior) return res.status(404).json({ error: 'Assignment not found', code: 'not_found' })
  if (prior.period_id) {
    const p = await sql`SELECT status FROM reporting_periods WHERE id = ${prior.period_id} AND org_id = ${orgId}` as Array<{ status: string }>
    const ps = p[0]?.status
    if (ps === 'locked' || ps === 'published') {
      return res.status(423).json({ error: `Reporting period is ${ps}. No further edits allowed.`, code: 'period_locked' })
    }
  }

  const facts = factsOf(prior)
  const touchedData = DATA_FIELDS.filter(f => patch[f as keyof typeof patch] !== undefined)
  const touchedRouting = ROUTING_FIELDS.filter(f => patch[f] !== undefined)
  const moving = patch.status !== undefined && patch.status !== prior.status

  // Data fields: preparer only, item editable, and the caller must have seen the current version.
  if (touchedData.length > 0) {
    const d = canEditData(facts, actor)
    if (!d.ok) return res.status(d.status).json({ error: d.message, code: d.code, fields: touchedData })
    if (expected === undefined) {
      return res.status(428).json({ error: 'Send the version you edited (expected_version or If-Match).', code: 'version_required' })
    }
    if (expected !== Number(prior.row_version)) {
      return res.status(409).json({
        error: 'Someone else changed this item since you opened it. Review their changes and try again.',
        code: 'edit_conflict', current: present(prior, actor, null),
      })
    }
    if (patch.evidence_ids) {
      const ids = patch.evidence_ids.filter(isUuid)
      if (ids.length) {
        const owned = await sql`SELECT count(*)::int AS n FROM evidence WHERE id = ANY(${ids}::uuid[]) AND assignment_id = ${id} AND org_id = ${orgId}` as Array<{ n: number }>
        if ((owned[0]?.n ?? 0) !== new Set(ids).size) return res.status(404).json({ error: 'Unknown evidence file', code: 'evidence_not_found' })
      }
    }
  }
  // Routing & deadlines are assignment management.
  if (touchedRouting.length > 0) {
    if (!loaded.permissions.has('admin.assignments')) {
      return res.status(403).json({ error: 'Changing the due date, reviewer, approver or department requires admin.assignments', code: 'forbidden' })
    }
    if (!(await ensureOwned(sql, res, orgId, [['users', [patch.reviewer_user_id, patch.approver_user_id]]]))) return
    const routing = await validateRouting(sql, orgId, {
      assigneeUserId: prior.assignee_user_id, assigneeEmail: prior.assignee_email,
      reviewerId: patch.reviewer_user_id !== undefined ? patch.reviewer_user_id : prior.reviewer_user_id,
      approverId: patch.approver_user_id !== undefined ? patch.approver_user_id : prior.approver_user_id,
    })
    if (routing) return res.status(routing.status).json(routing)
  }

  let transition: ReturnType<typeof decideTransition> | null = null
  if (moving) {
    const scope = await resolveScope(sql, orgId, { id: token.sub, email: token.email }, loaded.roleSlugs)
    const effective = touchedData.length > 0 ? { ...facts, preparedBy: token.sub } : facts
    transition = decideTransition(effective, patch.status!, { ...actor, inScope: entityInScope(scope, prior.entity_id) }, { reason: patch.comment })
    if (!transition.ok) return res.status(transition.status).json({ error: transition.message, code: transition.code })
  }
  if (touchedData.length === 0 && touchedRouting.length === 0 && !moving) {
    if (patch.comment === undefined) return res.status(400).json({ error: 'Nothing to change', code: 'empty_patch' })
    const participant = ['workflow.review', 'workflow.approve', 'admin.assignments'].some(p => loaded.permissions.has(p))
    const owner = (prior.assignee_email || '').toLowerCase() === (token.email || '').toLowerCase() || prior.assignee_user_id === token.sub
    if (!participant && !owner) return res.status(403).json({ error: 'Forbidden', code: 'forbidden' })
  }

  const kind = transition?.ok ? transition.kind : 'noop'
  const next = moving ? patch.status! : prior.status
  const isMove = moving && kind !== 'noop'
  const lt: LastTransition | null = isMove ? { from: facts.status, to: next as LastTransition['to'], by: token.sub, at: new Date().toISOString() } : null
  const leavingApproved = isMove && prior.status === 'approved'
  const enteringApproved = isMove && next === 'approved'
  const has = (k: keyof typeof patch) => patch[k] !== undefined
  const details = {
    kind: isMove ? kind : (touchedData.length ? 'edit' : touchedRouting.length ? 'routing' : 'comment'),
    from: prior.status, to: next,
    fields: [...touchedData, ...touchedRouting],
    comment: patch.comment ?? null,
    version: Number(prior.row_version) + 1,
  }

  const result = await sql`
    WITH upd AS (
      UPDATE question_assignments SET
        value             = CASE WHEN ${has('value')}::boolean THEN ${patch.value ?? null}::numeric ELSE value END,
        unit              = CASE WHEN ${has('unit')}::boolean THEN ${patch.unit ?? null}::text ELSE unit END,
        comment           = CASE WHEN ${has('comment')}::boolean THEN ${patch.comment ?? null}::text ELSE comment END,
        used_mode         = CASE WHEN ${has('used_mode')}::boolean THEN ${patch.used_mode ?? null}::text ELSE used_mode END,
        due_date          = CASE WHEN ${has('due_date')}::boolean THEN ${patch.due_date ?? null}::date ELSE due_date END,
        narrative_body    = CASE WHEN ${has('narrative_body')}::boolean THEN ${patch.narrative_body ?? null}::text ELSE narrative_body END,
        evidence_ids      = CASE WHEN ${has('evidence_ids')}::boolean THEN ${JSON.stringify(patch.evidence_ids ?? [])}::jsonb ELSE evidence_ids END,
        entry_modes       = CASE WHEN ${has('entry_modes')}::boolean THEN ${JSON.stringify(patch.entry_modes ?? ['Manual'])}::jsonb ELSE entry_modes END,
        formula           = CASE WHEN ${has('formula')}::boolean THEN ${patch.formula && patch.formula.trim().startsWith('=') ? patch.formula : null}::text ELSE formula END,
        reviewer_user_id  = CASE WHEN ${has('reviewer_user_id')}::boolean THEN ${patch.reviewer_user_id ?? null}::uuid ELSE reviewer_user_id END,
        approver_user_id  = CASE WHEN ${has('approver_user_id')}::boolean THEN ${patch.approver_user_id ?? null}::uuid ELSE approver_user_id END,
        owning_department = CASE WHEN ${has('owning_department')}::boolean THEN ${patch.owning_department || null}::text ELSE owning_department END,
        prepared_by       = CASE WHEN ${touchedData.length > 0}::boolean THEN ${token.sub}::uuid ELSE prepared_by END,
        status            = ${next}::text,
        last_transition   = CASE WHEN ${isMove}::boolean THEN ${lt ? JSON.stringify(lt) : null}::jsonb ELSE last_transition END,
        submitted_by      = CASE WHEN ${isMove && kind === 'submit'}::boolean THEN ${token.sub}::uuid
                                 WHEN ${isMove && kind === 'withdraw'}::boolean THEN NULL ELSE submitted_by END,
        submitted_at      = CASE WHEN ${isMove && kind === 'submit'}::boolean THEN now() ELSE submitted_at END,
        reviewed_by       = CASE WHEN ${isMove && next === 'reviewed'}::boolean THEN ${token.sub}::uuid ELSE reviewed_by END,
        reviewed_at       = CASE WHEN ${isMove && next === 'reviewed'}::boolean THEN now() ELSE reviewed_at END,
        approved_by       = CASE WHEN ${enteringApproved}::boolean THEN ${token.sub}::uuid WHEN ${leavingApproved}::boolean THEN NULL ELSE approved_by END,
        approved_at       = CASE WHEN ${enteringApproved}::boolean THEN now() WHEN ${leavingApproved}::boolean THEN NULL ELSE approved_at END,
        row_version       = row_version + 1,
        last_updated      = now()
      WHERE id = ${id} AND org_id = ${orgId} AND status = ${prior.status}
        AND (${touchedData.length > 0 ? expected ?? null : null}::int IS NULL OR row_version = ${expected ?? null}::int)
      RETURNING *
    ), sup AS (
      UPDATE assignment_approvals
         SET superseded_at = now(), superseded_by = ${token.sub}::uuid,
             superseded_reason = ${kind === 'undo' ? 'undo' : (patch.comment ?? 'reopened')}::text
       WHERE ${leavingApproved}::boolean AND superseded_at IS NULL AND assignment_id IN (SELECT id FROM upd)
      RETURNING id
    ), ins AS (
      INSERT INTO assignment_approvals
        (org_id, assignment_id, questionnaire_item_id, framework_id, gri_code, line_item, entity_id, period_id,
         response_type, value, unit, narrative_body, evidence_ids, content_hash, approved_by, approved_at, source)
      SELECT upd.org_id, upd.id, upd.questionnaire_item_id, upd.framework_id, upd.gri_code, upd.line_item, upd.entity_id, upd.period_id,
             upd.response_type, upd.value, upd.unit, upd.narrative_body, COALESCE(upd.evidence_ids, '[]'::jsonb),
             nexus_approval_hash(upd.id, upd.questionnaire_item_id, upd.entity_id, upd.period_id,
                                 upd.value, upd.unit, upd.narrative_body, upd.evidence_ids),
             ${token.sub}::uuid, now(), 'workflow'
        FROM upd
       WHERE ${enteringApproved}::boolean
      RETURNING id, content_hash
    ), aud AS (
      INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
      SELECT upd.org_id, ${token.sub}::uuid, ${isMove ? 'assignment.transition' : 'assignment.update'}::text, 'assignment', upd.id,
             ${JSON.stringify(details)}::jsonb || jsonb_build_object('approval_id', (SELECT id FROM ins), 'superseded', (SELECT count(*) FROM sup)),
             ${auditIp(req)}
        FROM upd
      RETURNING id
    )
    SELECT upd.id, (SELECT id FROM ins) AS approval_id, (SELECT content_hash FROM ins) AS approval_hash FROM upd
  ` as Array<{ id: string; approval_id: string | null; approval_hash: string | null }>

  if (result.length === 0) {
    const now = await loadRow(sql, orgId, id)
    const versionMoved = now && touchedData.length > 0 && Number(now.row_version) !== expected
    return res.status(409).json({
      error: 'The assignment changed while you were editing. Reload and try again.',
      code: versionMoved ? 'edit_conflict' : 'conflict',
      current: now ? present(now, actor, null) : null,
    })
  }

  if (isMove) {
    await emitTransitionNotifications(sql, orgId, prior, next, token, patch.comment ?? undefined)
    await appendChainRecord(sql, orgId, {
      record_type: `assignment_${next}`,
      reference_id: id,
      event_type: next === 'approved' ? 'Approved' : next === 'rejected' ? 'Corrected' : 'Submitted',
      facility_name: String(prior.line_item),
      metadata: {
        gri_code: prior.gri_code, prior_status: prior.status, new_status: next, actor: token.email,
        comment: patch.comment ?? null, approval_id: result[0].approval_id, approval_hash: result[0].approval_hash,
      },
    }).catch(() => { /* best-effort; the audit_log row is in the same statement as the change */ })
  }

  const row = await loadRow(sql, orgId, id)
  const scope = await resolveScope(sql, orgId, { id: token.sub, email: token.email }, loaded.roleSlugs)
  return res.status(200).json(row ? present(row, actor, scope) : null)
}

// ── remove-assignment ─────────────────────────────────────────────────────

export async function removeAssignment(ctx: Ctx, gate: TokenWithPerms) {
  const { req, res, sql } = ctx
  const parsed = z.object({ id: guid }).safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'valid id required', code: 'invalid_input' })
  const orgId = gate.org
  const rows = await sql`
    WITH del AS (
      DELETE FROM question_assignments qa
       WHERE qa.id = ${parsed.data.id} AND qa.org_id = ${orgId}
         AND qa.status IN ('not_started', 'in_progress', 'rejected')
         AND NOT EXISTS (SELECT 1 FROM assignment_approvals ap WHERE ap.assignment_id = qa.id)
      RETURNING qa.id, qa.gri_code, qa.entity_id, qa.assignee_email
    ), aud AS (
      INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
      SELECT ${orgId}, ${gate.sub}::uuid, 'assignment.delete', 'assignment', del.id,
             jsonb_build_object('gri_code', del.gri_code, 'entity_id', del.entity_id, 'assignee_email', del.assignee_email), ${auditIp(req)}
        FROM del
      RETURNING id
    )
    SELECT id FROM del
  ` as Array<{ id: string }>
  if (rows.length === 0) {
    const exists = await sql`SELECT status FROM question_assignments WHERE id = ${parsed.data.id} AND org_id = ${orgId}` as Array<{ status: string }>
    if (exists.length === 0) return res.status(404).json({ error: 'Assignment not found', code: 'not_found' })
    return res.status(409).json({ error: 'This item is in review or has been approved. It cannot be deleted; reassign it instead.', code: 'in_workflow' })
  }
  return res.status(200).json({ ok: true })
}

// ── chase-assignment (催办) ───────────────────────────────────────────────

export const CHASE_WINDOW_HOURS = 24

const chaseSchema = z.object({ id: guid, note: z.string().trim().max(500).optional() })

/** Who is holding the item up right now (the person a 催办 goes to). */
export async function currentHolders(sql: Sql, orgId: string, row: Row): Promise<Array<{ id: string | null; email: string; name: string | null }>> {
  if (['not_started', 'in_progress', 'rejected'].includes(row.status)) {
    return [{ id: row.assignee_user_id, email: row.assignee_email, name: (row.assignee_name as string) ?? null }]
  }
  const step = row.status === 'submitted' ? 'review' : row.status === 'reviewed' ? 'approve' : null
  if (!step) return []
  const named = step === 'review' ? row.reviewer_user_id : row.approver_user_id
  if (named) {
    const u = await sql`SELECT id, email, name FROM users WHERE id = ${named} AND org_id = ${orgId} AND is_active = true` as Array<{ id: string; email: string; name: string }>
    return u
  }
  return stepRecipients(sql, orgId, row.entity_id, step === 'review' ? 'workflow.review' : 'workflow.approve', [row.prepared_by, row.submitted_by, row.assignee_user_id])
}

/**
 * Active users holding `perm` who cover the entity: members on its path first
 * (the subsidiary / base reviewer); when nobody on the path holds it, the
 * org-wide holders (group office). The preparer/submitter is excluded.
 */
export async function stepRecipients(sql: Sql, orgId: string, entityId: string | null, perm: string, exclude: Array<string | null>) {
  const [resource, action] = perm.split('.')
  const ex = exclude.filter((x): x is string => !!x)
  const holders = (extra: ReturnType<Sql>) => sql`
    SELECT DISTINCT u.id, u.email, u.name
      FROM users u
      JOIN user_roles ur ON ur.user_id = u.id
      JOIN roles r ON r.id = ur.role_id AND r.org_id = u.org_id
      JOIN role_permissions rp ON rp.role_id = r.id
      JOIN permissions p ON p.id = rp.permission_id AND p.resource = ${resource} AND p.action = ${action}
     WHERE u.org_id = ${orgId} AND u.is_active = true AND NOT (u.id = ANY(${ex}::uuid[])) AND ${extra}
  ` as unknown as Promise<Array<{ id: string; email: string; name: string }>>
  const onPath = await holders(sql`EXISTS (
      WITH RECURSIVE path AS (
        SELECT id, parent_id FROM org_entities WHERE id = ${entityId} AND org_id = ${orgId}
        UNION ALL
        SELECT e.id, e.parent_id FROM org_entities e JOIN path p ON e.id = p.parent_id
      )
      SELECT 1 FROM org_members m WHERE m.org_id = ${orgId} AND m.user_id = u.id AND m.entity_id IN (SELECT id FROM path)
        AND NOT EXISTS (SELECT 1 FROM user_roles ur3 JOIN roles r3 ON r3.id = ur3.role_id
                         WHERE ur3.user_id = u.id AND r3.slug = ANY(${ORG_WIDE_SLUGS}::text[])))`)
  if (onPath.length > 0) return onPath
  return holders(sql`EXISTS (SELECT 1 FROM user_roles ur2 JOIN roles r2 ON r2.id = ur2.role_id
                     WHERE ur2.user_id = u.id AND r2.slug = ANY(${ORG_WIDE_SLUGS}::text[]))`)
}

export async function chaseAssignment(ctx: Ctx) {
  const { req, res, sql, token } = ctx
  const orgId = token.org
  const who = await actorFor(token)
  if (!who) return res.status(401).json({ error: 'User not found' })
  let b: z.infer<typeof chaseSchema>
  try { b = chaseSchema.parse(req.body) } catch (e) { return bad(res, e) }
  const row = await loadRow(sql, orgId, b.id)
  if (!row) return res.status(404).json({ error: 'Assignment not found', code: 'not_found' })
  const scope = await resolveScope(sql, orgId, { id: token.sub, email: token.email }, who.loaded.roleSlugs)
  const perms = who.loaded.permissions
  const named = row.reviewer_user_id === token.sub || row.approver_user_id === token.sub
  const allowed = named || perms.has('admin.assignments')
    || ((perms.has('workflow.review') || perms.has('workflow.approve')) && entityInScope(scope, row.entity_id))
  if (!allowed) return res.status(403).json({ error: 'You cannot send reminders for this item', code: 'forbidden' })
  if (row.status === 'approved') return res.status(409).json({ error: 'This item is already approved', code: 'nothing_to_chase' })

  const recent = await sql`
    SELECT max(created_at) AS at FROM assignment_reminders
     WHERE assignment_id = ${b.id} AND kind = 'chase' AND created_at > now() - make_interval(hours => ${CHASE_WINDOW_HOURS})
  ` as Array<{ at: string | Date | null }>
  if (recent[0]?.at) {
    const next = new Date(new Date(recent[0].at).getTime() + CHASE_WINDOW_HOURS * 3600_000).toISOString()
    return res.status(429).json({ error: 'A reminder was already sent in the last 24 hours', code: 'chase_too_soon', next_allowed_at: next })
  }
  const holders = (await currentHolders(sql, orgId, row)).filter(h => h.email && h.id !== token.sub)
  if (holders.length === 0) return res.status(409).json({ error: 'Nobody to remind for this item', code: 'nothing_to_chase' })

  const today = new Date().toISOString().slice(0, 10)
  const written = await sql`
    WITH src AS (
      SELECT * FROM jsonb_to_recordset(${JSON.stringify(holders.map(h => ({ id: h.id, email: h.email.toLowerCase() })))}::jsonb) AS x(id uuid, email text)
    ), ins AS (
      INSERT INTO assignment_reminders (org_id, assignment_id, kind, recipient_user_id, recipient_email, sent_on, due_date, sent_by, note)
      SELECT ${orgId}, ${b.id}, 'chase', src.id, src.email, ${today}::date, ${row.due_date as string | null}::date, ${token.sub}::uuid, ${b.note ?? null}
        FROM src
      ON CONFLICT (assignment_id, kind, recipient_email, sent_on) DO NOTHING
      RETURNING recipient_email
    ), aud AS (
      INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
      SELECT ${orgId}, ${token.sub}::uuid, 'assignment.chase', 'assignment', ${b.id}::uuid,
             jsonb_build_object('recipients', (SELECT jsonb_agg(recipient_email) FROM ins), 'note', ${b.note ?? null}::text, 'status', ${row.status}::text),
             ${auditIp(req)}
       WHERE EXISTS (SELECT 1 FROM ins)
      RETURNING id
    )
    SELECT recipient_email FROM ins
  ` as Array<{ recipient_email: string }>
  if (written.length === 0) return res.status(429).json({ error: 'A reminder was already sent today', code: 'chase_too_soon' })

  const actorName = (await sql`SELECT name FROM users WHERE id = ${token.sub}` as Array<{ name: string }>)[0]?.name ?? token.email
  for (const h of holders) {
    await notify({
      orgId, userId: h.id, toEmail: h.email, kind: 'chase',
      subject: `Reminder · ${row.gri_code}`, body: b.note || `${actorName} is waiting on ${row.gri_code}.`,
      message: {
        key: 'notify.chase',
        params: { actor: actorName, code: String(row.gri_code), item: String(row.line_item), due: (row.due_date as string | null) || '$t:common.tbd', note: b.note || '' },
        paramsByLocale: row.line_item_zh ? { zh: { item: String(row.line_item_zh) } } : undefined,
        bodyVariant: b.note ? 'body_note' : 'body',
      },
      route: ['not_started', 'in_progress', 'rejected'].includes(row.status) ? '/my-tasks' : row.status === 'submitted' ? '/workflow/review' : '/workflow/approval',
      relatedAssignmentId: b.id,
    })
  }
  return res.status(200).json({ ok: true, recipients: written.map(w => w.recipient_email) })
}

// ── Transition notifications ──────────────────────────────────────────────

async function emitTransitionNotifications(sql: Sql, orgId: string, prior: Row, next: string, token: TokenPayload, comment?: string) {
  const ref = `${prior.gri_code} · ${String(prior.line_item).slice(0, 60)}`
  const send = async (to: { id: string | null; email: string }, kind: string, route: string) => {
    if (!to.email || to.id === token.sub || to.email.toLowerCase() === (token.email || '').toLowerCase()) return
    await notify({
      orgId, userId: to.id, toEmail: to.email, kind, subject: `${kind} · ${ref}`, route, relatedAssignmentId: prior.id,
      message: { key: `notify.status.${kind}`, params: { ref, assignee: String(prior.assignee_name), comment: comment || '$t:notify.status.rejected.body_default' } },
    })
  }
  try {
    if (next === 'submitted') {
      for (const r of await currentHolders(sql, orgId, { ...prior, status: 'submitted' } as Row)) await send(r, 'review_requested', '/workflow/review')
    } else if (next === 'reviewed') {
      for (const r of await currentHolders(sql, orgId, { ...prior, status: 'reviewed' } as Row)) await send(r, 'approval_requested', '/workflow/approval')
    } else if (next === 'approved') {
      await send({ id: prior.assignee_user_id, email: prior.assignee_email }, 'approved', '/my-tasks')
    } else if (next === 'rejected') {
      await send({ id: prior.assignee_user_id, email: prior.assignee_email }, 'rejected', '/my-tasks')
    }
  } catch (err) {
    console.error('[collection] notify failed (non-fatal):', err instanceof Error ? err.message : err)
  }
}

export { loadRow as loadAssignmentRow, present as presentAssignment }
