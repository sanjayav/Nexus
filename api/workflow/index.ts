import type { VercelRequest, VercelResponse } from '@vercel/node'
import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { getDb } from '../_db.js'
import { verifyToken, cors, requirePermission, loadPermissions, type TokenPayload } from '../_auth.js'
import { contentDisposition } from '../_http.js'
import { auditIp } from '../_audit.js'
import { loadOwnedDataValue } from '../_tenancy.js'
import { resolveScope, entityInScope } from '../_collectionScope.js'
import { loadAssignmentRow } from '../_collection.js'
import { listApprovedValues, getApproval, listApprovalsForAssignment } from '../_approvedValues.js'
import { canEditData, type AssignmentFacts } from '../../shared/workflow/assignmentFsm.js'

// Re-exported for callers that used to reach it through this module.
export { loadOwnedDataValue }

/**
 * /api/workflow — questionnaire tree, evidence files, approved values and
 * assignment history for the ONE collection pipeline (question_assignments;
 * transitions live in /api/org update-assignment, api/_collection.ts).
 *
 * The parallel data_value submit → review → approve → publish path was
 * retired (M8): its actions answer 410 so an old client fails loudly instead
 * of writing figures no report reads.
 *
 * GET  ?view=tree | historical
 *      ?view=evidence&assignment_id=      files on an assignment (scope-checked)
 *      ?view=evidence-file&evidence_id=   download
 *      ?view=approved-values&period_id=[&entity_id=][&question_id=|&framework_id=&gri_code=]
 *      ?view=approval&id=                 one cited approval (current or superseded)
 *      ?view=assignment-history&id=       transitions, approvals, reminders
 * POST upload-evidence { assignment_id, filename, file_type, content_base64, expected_version? }
 *      remove-evidence { evidence_id }
 */
const RETIRED_ACTIONS = new Set(['enter-value', 'submit', 'review', 'approve', 'publish'])
const RETIRED_VIEWS = new Set(['review-queue', 'approval-queue'])
const RETIRED_MESSAGE = 'The data_value workflow was retired. Values travel through assignments: /api/org update-assignment (submit → review → approve); reports read approved values.'

const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024
const EVIDENCE_TYPES = new Set([
  'application/pdf', 'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv', 'image/png', 'image/jpeg',
])
const guid = z.guid()

type Sql = ReturnType<typeof getDb>
type Row = NonNullable<Awaited<ReturnType<typeof loadAssignmentRow>>>

/** The assignment if the caller may see it (scope, assignee, named reviewer/approver), else null. */
async function visibleAssignment(sql: Sql, token: TokenPayload, id: string) {
  if (!guid.safeParse(id).success) return null
  const row = await loadAssignmentRow(sql, token.org, id)
  if (!row) return null
  const loaded = await loadPermissions(token)
  if (!loaded) return null
  const scope = await resolveScope(sql, token.org, { id: token.sub, email: token.email }, loaded.roleSlugs)
  const me = token.sub
  const mine = row.assignee_user_id === me || (row.assignee_email || '').toLowerCase() === (token.email || '').toLowerCase()
  if (!(entityInScope(scope, row.entity_id) || mine || row.reviewer_user_id === me || row.approver_user_id === me)) return null
  return { row, loaded }
}

const factsOf = (row: Row): AssignmentFacts => ({
  status: row.status as AssignmentFacts['status'], assigneeUserId: row.assignee_user_id, assigneeEmail: row.assignee_email,
  preparedBy: row.prepared_by, submittedBy: row.submitted_by, lastTransition: row.last_transition,
})

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res, req)
  if (req.method === 'OPTIONS') return res.status(204).end()

  const token = await verifyToken(req)
  if (!token) return res.status(401).json({ error: 'Unauthorized' })

  const sql = getDb()

  if (req.method === 'GET') {
    const view = String(req.query.view || '')

    if (RETIRED_VIEWS.has(view)) return res.status(410).json({ error: RETIRED_MESSAGE, code: 'gone' })

    if (view === 'tree') {
      const frameworkId = String(req.query.framework_id || 'gri')
      try {
        // line_item_zh via to_jsonb(row): NULL, not an error, before the column exists.
        const items = await sql`
          SELECT id, section, subsection, gri_code, line_item, unit, scope_split,
                 default_workflow_role, entry_mode_default, target_fy2026,
                 footnote_refs, reporting_scope, framework_id,
                 to_jsonb(questionnaire_item) ->> 'line_item_zh' AS line_item_zh
          FROM questionnaire_item
          WHERE framework_id = ${frameworkId}
          ORDER BY reporting_scope, section, subsection, gri_code, line_item
        `
        return res.status(200).json(items)
      } catch (err: unknown) {
        console.error('[workflow tree]', err)
        return res.status(500).json({ error: 'Could not load the questionnaire' })
      }
    }

    if (view === 'historical') {
      const questionId = String(req.query.question_id || '')
      if (!guid.safeParse(questionId).success) return res.status(400).json({ error: 'question_id required' })
      const rows = await sql`
        SELECT year, scope_key, value, source_report, confidence_score
        FROM historical_value
        WHERE questionnaire_item_id = ${questionId}
        ORDER BY year ASC
      `
      return res.status(200).json(rows)
    }

    if (view === 'evidence') {
      const assignmentId = String(req.query.assignment_id || '')
      const seen = await visibleAssignment(sql, token, assignmentId)
      if (!seen) return res.status(404).json({ error: 'Assignment not found', code: 'not_found' })
      const rows = await sql`
        SELECT e.id, e.filename, e.file_type, e.file_size, e.file_hash, e.uploaded_at, u.name AS uploaded_by_name
          FROM evidence e
          LEFT JOIN users u ON u.id = e.uploaded_by
         WHERE e.assignment_id = ${assignmentId} AND e.org_id = ${token.org}
         ORDER BY e.uploaded_at DESC
      `
      return res.status(200).json(rows)
    }

    if (view === 'evidence-file') {
      const evidenceId = String(req.query.evidence_id || '')
      if (!guid.safeParse(evidenceId).success) return res.status(404).json({ error: 'Not found' })
      // Assignment evidence (org + scope), or a legacy file on one of the org's data values.
      const rows = await sql`
        SELECT e.filename, e.file_type, e.file_bytes, e.assignment_id
          FROM evidence e
          LEFT JOIN data_value dv ON dv.id = e.data_value_id
          LEFT JOIN users eu ON eu.id = dv.entered_by
          LEFT JOIN reporting_year ry ON ry.id = dv.reporting_year_id
         WHERE e.id = ${evidenceId}
           AND (e.org_id = ${token.org}
                OR (e.org_id IS NULL AND COALESCE((to_jsonb(dv) ->> 'org_id')::uuid, eu.org_id, ry.organisation_id) = ${token.org}))
      ` as Array<{ filename: string; file_type: string | null; file_bytes: Buffer | Uint8Array | null; assignment_id: string | null }>
      const f = rows[0]
      if (!f || !f.file_bytes) return res.status(404).json({ error: 'Not found' })
      if (f.assignment_id && !(await visibleAssignment(sql, token, f.assignment_id))) return res.status(404).json({ error: 'Not found' })
      const buf = Buffer.isBuffer(f.file_bytes) ? f.file_bytes : Buffer.from(f.file_bytes)
      res.setHeader('Content-Type', f.file_type || 'application/octet-stream')
      res.setHeader('Content-Disposition', contentDisposition(f.filename))
      return res.status(200).send(buf)
    }

    if (view === 'approved-values') {
      const gate = await requirePermission(req, res, 'reports.view')
      if (!gate) return
      const periodId = String(req.query.period_id || '')
      if (!guid.safeParse(periodId).success) return res.status(400).json({ error: 'period_id required', code: 'invalid_input' })
      const entityId = req.query.entity_id ? String(req.query.entity_id) : undefined
      const questionId = req.query.question_id ? String(req.query.question_id) : undefined
      const rows = await listApprovedValues(sql, token.org, {
        periodId,
        entityIds: entityId ? [entityId] : undefined,
        questionIds: questionId ? [questionId] : undefined,
        frameworkId: req.query.framework_id ? String(req.query.framework_id) : undefined,
        griCodes: req.query.gri_code ? [String(req.query.gri_code)] : undefined,
      })
      return res.status(200).json(rows)
    }

    if (view === 'approval') {
      const gate = await requirePermission(req, res, 'reports.view')
      if (!gate) return
      const a = await getApproval(sql, token.org, String(req.query.id || ''))
      if (!a) return res.status(404).json({ error: 'Approval not found', code: 'not_found' })
      return res.status(200).json(a)
    }

    if (view === 'assignment-history') {
      const id = String(req.query.id || '')
      const seen = await visibleAssignment(sql, token, id)
      if (!seen) return res.status(404).json({ error: 'Assignment not found', code: 'not_found' })
      const [events, reminders, approvals] = await Promise.all([
        sql`
          SELECT al.id, al.action, al.details, al.created_at, u.name AS actor_name, u.email AS actor_email
            FROM audit_log al LEFT JOIN users u ON u.id = al.user_id
           WHERE al.org_id = ${token.org} AND al.resource_type = 'assignment' AND al.resource_id = ${id}
           ORDER BY al.created_at ASC
        ` as unknown as Promise<Array<{ id: string; action: string; details: Record<string, unknown> | null; created_at: string; actor_name: string | null; actor_email: string | null }>>,
        sql`
          SELECT r.id, r.kind, r.recipient_email, r.note, r.created_at, u.name AS sender_name
            FROM assignment_reminders r LEFT JOIN users u ON u.id = r.sent_by
           WHERE r.org_id = ${token.org} AND r.assignment_id = ${id}
           ORDER BY r.created_at ASC
        ` as unknown as Promise<Array<{ id: string; kind: string; recipient_email: string; note: string | null; created_at: string; sender_name: string | null }>>,
        listApprovalsForAssignment(sql, token.org, id),
      ])
      return res.status(200).json({
        events: events.map(e => ({
          id: e.id,
          action: e.action,
          kind: (e.details?.kind as string | undefined) ?? null,
          from: (e.details?.from as string | undefined) ?? null,
          to: (e.details?.to as string | undefined) ?? null,
          comment: (e.details?.comment as string | undefined) ?? null,
          actor_name: e.actor_name,
          actor_email: e.actor_email,
          at: e.created_at,
        })),
        reminders: reminders.map(r => ({ id: r.id, kind: r.kind, recipient: r.recipient_email, note: r.note, sender_name: r.sender_name, at: r.created_at })),
        approvals,
      })
    }

    // Legacy view — workflow_tasks list (pre-Nexus)
    const { status, assigned_to, type, priority } = req.query as Record<string, string | undefined>
    try {
      const rows = await sql`
        SELECT wt.*, ua.name AS assigned_to_name, us.name AS submitted_by_name, f.name AS facility_name
        FROM workflow_tasks wt
        LEFT JOIN users ua ON ua.id = wt.assigned_to
        LEFT JOIN users us ON us.id = wt.submitted_by
        LEFT JOIN facilities f ON f.id = wt.facility_id
        WHERE wt.org_id = ${token.org}
          AND (${status || null}::text IS NULL OR wt.status = ${status || null})
          AND (${assigned_to || null}::uuid IS NULL OR wt.assigned_to = ${assigned_to || null}::uuid)
          AND (${type || null}::text IS NULL OR wt.type = ${type || null})
          AND (${priority || null}::text IS NULL OR wt.priority = ${priority || null})
        ORDER BY
          CASE wt.priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 WHEN 'low' THEN 4 ELSE 5 END,
          wt.due_date ASC NULLS LAST,
          wt.created_at DESC
      `
      return res.status(200).json(rows)
    } catch (err: unknown) {
      console.error('[workflow tasks]', err)
      return res.status(500).json({ error: 'Could not load tasks' })
    }
  }

  if (req.method === 'POST') {
    const action = typeof req.body?.action === 'string' ? req.body.action as string : undefined

    if (action && RETIRED_ACTIONS.has(action)) return res.status(410).json({ error: RETIRED_MESSAGE, code: 'gone' })

    // --- upload-evidence: inline BYTEA, SHA-256, ≤ 5 MB; recorded on the assignment in one statement ---
    if (action === 'upload-evidence') {
      const schema = z.object({
        assignment_id: guid,
        filename: z.string().trim().min(1).max(255),
        file_type: z.string().max(200).nullable().optional(),
        content_base64: z.string().min(1),
        expected_version: z.number().int().positive().optional(),
      })
      const parsed = schema.safeParse(req.body)
      if (!parsed.success) return res.status(400).json({ error: 'assignment_id, filename and content_base64 are required', code: 'invalid_input' })
      const b = parsed.data
      if (b.file_type && !EVIDENCE_TYPES.has(b.file_type)) return res.status(415).json({ error: 'Unsupported file type', code: 'unsupported_type' })
      const buf = Buffer.from(b.content_base64, 'base64')
      if (buf.length === 0) return res.status(400).json({ error: 'Empty file payload', code: 'empty_file' })
      if (buf.length > MAX_EVIDENCE_BYTES) return res.status(413).json({ error: `File too large (${Math.round(buf.length / 1024)} KB). Max 5 MB.`, code: 'too_large' })

      const seen = await visibleAssignment(sql, token, b.assignment_id)
      if (!seen) return res.status(404).json({ error: 'Assignment not found', code: 'not_found' })
      const { row, loaded } = seen
      const d = canEditData(factsOf(row), { userId: token.sub, email: token.email || '', permissions: loaded.permissions })
      if (!d.ok) return res.status(d.status).json({ error: d.message, code: d.code })
      if (b.expected_version !== undefined && b.expected_version !== Number(row.row_version)) {
        return res.status(409).json({ error: 'Someone else changed this item since you opened it.', code: 'edit_conflict' })
      }
      const evidenceId = randomUUID()
      const hash = '0x' + createHash('sha256').update(buf).digest('hex')
      // The file only lands if the assignment is still editable (the INSERT reads from the UPDATE).
      const out = await sql`
        WITH upd AS (
          UPDATE question_assignments
             SET evidence_ids = COALESCE(evidence_ids, '[]'::jsonb) || jsonb_build_array(${evidenceId}::text),
                 prepared_by = ${token.sub}::uuid,
                 row_version = row_version + 1, last_updated = now()
           WHERE id = ${b.assignment_id} AND org_id = ${token.org} AND status IN ('not_started', 'in_progress', 'rejected')
          RETURNING id, org_id, row_version
        ), ev AS (
          INSERT INTO evidence (id, assignment_id, org_id, filename, file_type, file_size, file_bytes, uploaded_by, file_hash)
          SELECT ${evidenceId}::uuid, upd.id, upd.org_id, ${b.filename}, ${b.file_type ?? null}, ${buf.length}, ${buf}, ${token.sub}::uuid, ${hash}
            FROM upd
          RETURNING id, filename, file_type, file_size, file_hash, uploaded_at
        ), aud AS (
          INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
          SELECT upd.org_id, ${token.sub}::uuid, 'assignment.evidence_add', 'assignment', upd.id,
                 jsonb_build_object('kind', 'evidence', 'evidence_id', ${evidenceId}::text, 'filename', ${b.filename}::text, 'sha256', ${hash}::text, 'bytes', ${buf.length}::int),
                 ${auditIp(req)}
            FROM upd
          RETURNING id
        )
        SELECT ev.*, (SELECT row_version FROM upd) AS row_version FROM ev
      ` as Array<{ id: string; row_version: number }>
      if (!out[0]) return res.status(409).json({ error: 'The item is no longer editable', code: 'conflict' })
      return res.status(201).json(out[0])
    }

    // --- remove-evidence: only while the assignment is editable, by its preparer ---
    if (action === 'remove-evidence') {
      const id = String(req.body?.evidence_id || '')
      if (!guid.safeParse(id).success) return res.status(400).json({ error: 'evidence_id required', code: 'invalid_input' })
      const ev = await sql`SELECT id, assignment_id FROM evidence WHERE id = ${id} AND org_id = ${token.org}` as Array<{ id: string; assignment_id: string | null }>
      if (!ev[0]?.assignment_id) return res.status(404).json({ error: 'Evidence not found', code: 'not_found' })
      const seen = await visibleAssignment(sql, token, ev[0].assignment_id)
      if (!seen) return res.status(404).json({ error: 'Evidence not found', code: 'not_found' })
      const { row, loaded } = seen
      const d = canEditData(factsOf(row), { userId: token.sub, email: token.email || '', permissions: loaded.permissions })
      if (!d.ok) return res.status(d.status).json({ error: d.message, code: d.code })
      const out = await sql`
        WITH upd AS (
          UPDATE question_assignments
             SET evidence_ids = COALESCE((SELECT jsonb_agg(x) FROM jsonb_array_elements(evidence_ids) x WHERE x <> to_jsonb(${id}::text)), '[]'::jsonb),
                 row_version = row_version + 1, last_updated = now()
           WHERE id = ${row.id} AND org_id = ${token.org} AND status IN ('not_started', 'in_progress', 'rejected')
          RETURNING id, org_id, row_version
        ), del AS (
          DELETE FROM evidence WHERE id = ${id} AND org_id = ${token.org} AND EXISTS (SELECT 1 FROM upd) RETURNING id
        ), aud AS (
          INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
          SELECT upd.org_id, ${token.sub}::uuid, 'assignment.evidence_remove', 'assignment', upd.id,
                 jsonb_build_object('kind', 'evidence', 'evidence_id', ${id}::text), ${auditIp(req)}
            FROM upd
          RETURNING id
        )
        SELECT (SELECT row_version FROM upd) AS row_version, (SELECT count(*) FROM del)::int AS deleted
      ` as Array<{ row_version: number | null; deleted: number }>
      if (!out[0]?.row_version) return res.status(409).json({ error: 'The item is no longer editable', code: 'conflict' })
      return res.status(200).json({ ok: true, row_version: out[0].row_version })
    }

    if (action) return res.status(400).json({ error: `Unknown action: ${action}`, code: 'unknown_action' })

    // --- Legacy: create a workflow_tasks row (pre-Nexus API, no action) ---
    const { type, title, description, facility_id, data_type, period, priority, assigned_to, due_date } = req.body ?? {}
    if (!title) return res.status(400).json({ error: 'Task title is required' })
    try {
      const created = await sql`
        INSERT INTO workflow_tasks (
          org_id, type, title, description, facility_id, data_type, period,
          priority, assigned_to, due_date, submitted_by
        ) VALUES (
          ${token.org}, ${type || 'review'}, ${title}, ${description || null},
          ${facility_id || null}, ${data_type || null}, ${period || null},
          ${priority || 'medium'}, ${assigned_to || null}, ${due_date || null},
          ${token.sub}
        )
        RETURNING *
      `
      return res.status(201).json(created[0])
    } catch (err: unknown) {
      console.error('[workflow task create]', err)
      return res.status(500).json({ error: 'Could not create the task' })
    }
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
