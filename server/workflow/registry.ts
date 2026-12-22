/**
 * /api/workflow — questionnaire tree, evidence files, approved values and
 * assignment history for the ONE collection pipeline (question_assignments;
 * transitions live in /api/org update-assignment, server/collection/collection.ts).
 *
 *   workflowViews          GET ?view=…  signed-in members
 *   workflowActions        POST {action} signed-in members
 *   publicWorkflowViews    GET ?view=evidence-file&ticket=  (no bearer: a new tab sends no headers)
 *
 * Most entries are `'member'`: what a member may touch is decided per
 * assignment (collection scope, assignee / reviewer / approver, the FSM) in
 * server/workflow/access.ts. Approved values need reports.view.
 *
 * Storage and the two upload paths: server/collection/evidence.ts.
 */
import { clearUploadIntent, ownsUploadIntent, recordUploadIntent } from '../platform/uploadSweep.js'
import { createHash, randomUUID } from 'node:crypto'
import { defineAction, definePublicAction, type PublicRegistry, type Registry } from '../http/registry.js'
import type { PublicActionContext, SessionContext } from '../http/context.js'
import { httpError } from '../http/errors.js'
import { created } from '../http/route.js'
import { getDb } from '../platform/db.js'
import {
  EVIDENCE_MAX_BYTES,
  SIGNED_DOWNLOAD_TTL_SECONDS,
  SIGNED_UPLOAD_TTL_SECONDS,
  discardObject,
  evidenceObjectPath,
  getStorage,
  requireStorage,
} from '../platform/storage.js'
import {
  isEvidenceType,
  issueDownloadTicket,
  recordEvidence,
  redeemDownloadTicket,
  resolveEvidenceType,
} from '../collection/evidence.js'
import { listApprovedValues, getApproval, listApprovalsForAssignment } from '../collection/approvedValues.js'
import {
  publicWorkflowViewQueries,
  workflowActionBodies as b,
  workflowViewQueries as q,
  type EvidenceLink,
  type EvidenceUploadTarget,
} from '../../shared/contracts/workflow.js'
import {
  assertCanEditData,
  editableAssignment,
  evidenceTooLarge,
  findEvidenceFile,
  sendEvidenceFile,
  visibleAssignment,
  withStorage,
} from './access.js'

const sha256 = (bytes: Buffer) => '0x' + createHash('sha256').update(bytes).digest('hex')
const recorder = (ctx: SessionContext) => ({ sub: ctx.principal.sub, org: ctx.orgId, ip: ctx.ip || null })

// ─── Views ──────────────────────────────────────────────────────────────

export const workflowViews = {
  tree: defineAction({
    permission: 'member',
    schema: q.tree,
    // *_zh via to_jsonb(row): NULL, not an error, where a framework has no Chinese names.
    run: (ctx: SessionContext, i) => ctx.sql`
      SELECT id, section, subsection, gri_code, line_item, unit, scope_split,
             default_workflow_role, entry_mode_default, target_fy2026,
             footnote_refs, reporting_scope, framework_id,
             to_jsonb(questionnaire_item) ->> 'line_item_zh' AS line_item_zh,
             to_jsonb(questionnaire_item) ->> 'section_zh' AS section_zh,
             to_jsonb(questionnaire_item) ->> 'subsection_zh' AS subsection_zh
      FROM questionnaire_item
      WHERE framework_id = ${i.framework_id || 'gri'}
      ORDER BY reporting_scope, section, subsection, gri_code, line_item
    `,
  }),

  historical: defineAction({
    permission: 'member',
    schema: q.historical,
    run: (ctx: SessionContext, i) => ctx.sql`
      SELECT year, scope_key, value, source_report, confidence_score
      FROM historical_value
      WHERE questionnaire_item_id = ${i.question_id}
      ORDER BY year ASC
    `,
  }),

  evidence: defineAction({
    permission: 'member',
    schema: q.evidence,
    run: async (ctx: SessionContext, i) => {
      if (!(await visibleAssignment(ctx.sql, ctx.principal, i.assignment_id))) throw httpError.notFound()
      return ctx.sql`
        SELECT e.id, e.filename, e.file_type, e.file_size, e.file_hash, e.uploaded_at, u.name AS uploaded_by_name
          FROM evidence e
          LEFT JOIN users u ON u.id = e.uploaded_by
         WHERE e.assignment_id = ${i.assignment_id} AND e.org_id = ${ctx.orgId}
         ORDER BY e.uploaded_at DESC
      `
    },
  }),

  'evidence-file': defineAction({
    permission: 'member',
    schema: q['evidence-file'],
    run: async (ctx: SessionContext, i) => {
      const f = await findEvidenceFile(ctx.sql, ctx.principal, i.evidence_id)
      if (!f) throw httpError.notFound()
      return sendEvidenceFile(ctx, f)
    },
  }),

  /** A URL valid for 60 seconds: a signed object URL, or this route with a ticket for database-held bytes. */
  'evidence-link': defineAction({
    permission: 'member',
    schema: q['evidence-link'],
    run: async (ctx: SessionContext, i): Promise<EvidenceLink> => {
      const f = await findEvidenceFile(ctx.sql, ctx.principal, i.evidence_id)
      if (!f) throw httpError.notFound()
      ctx.header('Cache-Control', 'private, no-store')
      const url = f.storage_path
        ? await withStorage(() =>
            requireStorage().signedDownloadUrl('evidence', f.storage_path as string, {
              expiresIn: SIGNED_DOWNLOAD_TTL_SECONDS,
              downloadAs: f.filename,
            }),
          )
        : `/api/workflow?view=evidence-file&evidence_id=${encodeURIComponent(i.evidence_id)}&ticket=${encodeURIComponent(await issueDownloadTicket(ctx.principal, i.evidence_id))}`
      return { url, expires_in: SIGNED_DOWNLOAD_TTL_SECONDS }
    },
  }),

  'approved-values': defineAction({
    permission: 'reports.view',
    schema: q['approved-values'],
    run: (ctx: SessionContext, i) =>
      listApprovedValues(ctx.sql, ctx.orgId, {
        periodId: i.period_id,
        entityIds: i.entity_id ? [i.entity_id] : undefined,
        questionIds: i.question_id ? [i.question_id] : undefined,
        frameworkId: i.framework_id || undefined,
        griCodes: i.gri_code ? [i.gri_code] : undefined,
      }),
  }),

  /** One cited approval (current or superseded). */
  approval: defineAction({
    permission: 'reports.view',
    schema: q.approval,
    run: async (ctx: SessionContext, i) => {
      const a = await getApproval(ctx.sql, ctx.orgId, i.id)
      if (!a) throw httpError.notFound()
      return a
    },
  }),

  /** Transitions, reminders and approvals of one assignment. */
  'assignment-history': defineAction({
    permission: 'member',
    schema: q['assignment-history'],
    run: async (ctx: SessionContext, i) => {
      if (!(await visibleAssignment(ctx.sql, ctx.principal, i.id))) throw httpError.notFound()
      const [eventRows, reminderRows, approvals] = await Promise.all([
        ctx.sql`
          SELECT al.id, al.action, al.details, al.created_at, u.name AS actor_name, u.email AS actor_email
            FROM audit_log al LEFT JOIN users u ON u.id = al.user_id
           WHERE al.org_id = ${ctx.orgId} AND al.resource_type = 'assignment' AND al.resource_id = ${i.id}
           ORDER BY al.created_at ASC
        `,
        ctx.sql`
          SELECT r.id, r.kind, r.recipient_email, r.note, r.created_at, u.name AS sender_name
            FROM assignment_reminders r LEFT JOIN users u ON u.id = r.sent_by
           WHERE r.org_id = ${ctx.orgId} AND r.assignment_id = ${i.id}
           ORDER BY r.created_at ASC
        `,
        listApprovalsForAssignment(ctx.sql, ctx.orgId, i.id),
      ])
      const events = eventRows as Array<{
        id: string
        action: string
        details: Record<string, unknown> | null
        created_at: string
        actor_name: string | null
        actor_email: string | null
      }>
      const reminders = reminderRows as Array<{
        id: string
        kind: string
        recipient_email: string
        note: string | null
        created_at: string
        sender_name: string | null
      }>
      const detail = (e: { details: Record<string, unknown> | null }, k: string) =>
        (e.details?.[k] as string | undefined) ?? null
      return {
        events: events.map((e) => ({
          id: e.id,
          action: e.action,
          kind: detail(e, 'kind'),
          from: detail(e, 'from'),
          to: detail(e, 'to'),
          comment: detail(e, 'comment'),
          actor_name: e.actor_name,
          actor_email: e.actor_email,
          at: e.created_at,
        })),
        reminders: reminders.map((r) => ({
          id: r.id,
          kind: r.kind,
          recipient: r.recipient_email,
          note: r.note,
          sender_name: r.sender_name,
          at: r.created_at,
        })),
        approvals,
      }
    },
  }),

  /** Legacy pre-Nexus task list (GET without `view`). */
  tasks: defineAction({
    permission: 'member',
    schema: q.tasks,
    run: (ctx: SessionContext, i) => ctx.sql`
      SELECT wt.*, ua.name AS assigned_to_name, us.name AS submitted_by_name, f.name AS facility_name
      FROM workflow_tasks wt
      LEFT JOIN users ua ON ua.id = wt.assigned_to
      LEFT JOIN users us ON us.id = wt.submitted_by
      LEFT JOIN facilities f ON f.id = wt.facility_id
      WHERE wt.org_id = ${ctx.orgId}
        AND (${i.status || null}::text IS NULL OR wt.status = ${i.status || null})
        AND (${i.assigned_to ?? null}::uuid IS NULL OR wt.assigned_to = ${i.assigned_to ?? null}::uuid)
        AND (${i.type || null}::text IS NULL OR wt.type = ${i.type || null})
        AND (${i.priority || null}::text IS NULL OR wt.priority = ${i.priority || null})
      ORDER BY
        CASE wt.priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 WHEN 'low' THEN 4 ELSE 5 END,
        wt.due_date ASC NULLS LAST,
        wt.created_at DESC
    `,
  }),
} satisfies Registry<SessionContext>

// ─── Public view ────────────────────────────────────────────────────────

/** The context the public entry runs with (server/http/context.ts). */
export type PublicWorkflowContext = PublicActionContext

export const publicWorkflowViews = {
  /** A file opened with the 60-second ticket from `evidence-link`, as the user it was issued to. */
  'evidence-file': definePublicAction({
    schema: publicWorkflowViewQueries['evidence-file'],
    run: async (ctx, i) => {
      const holder = await redeemDownloadTicket(i.ticket, i.evidence_id)
      if (!holder) throw httpError.unauthorized('link_expired')
      const f = await findEvidenceFile(getDb(holder.org_region), holder, i.evidence_id)
      if (!f) throw httpError.notFound()
      return sendEvidenceFile(ctx, f)
    },
  }),
} satisfies PublicRegistry

// ─── Actions ────────────────────────────────────────────────────────────

export const workflowActions = {
  /** The bytes in the request body (small files, API clients). */
  'upload-evidence': defineAction({
    permission: 'member',
    schema: b['upload-evidence'],
    run: async (ctx: SessionContext, i) => {
      if (i.file_type && !isEvidenceType(i.file_type)) throw httpError.unsupportedType()
      const buf = Buffer.from(i.content_base64, 'base64')
      if (buf.length === 0) throw httpError.badRequest('empty_file')
      if (buf.length > EVIDENCE_MAX_BYTES) throw evidenceTooLarge(buf.length)
      await editableAssignment(ctx, i.assignment_id, i.expected_version)

      const evidenceId = randomUUID()
      const store = getStorage()
      // With Supabase Storage the object is written first; the row only lands if the assignment is still editable.
      const fileType = store ? resolveEvidenceType(i.filename, i.file_type) : (i.file_type ?? null)
      if (store && !fileType) throw httpError.unsupportedType()
      const path = store ? evidenceObjectPath(ctx.orgId, i.assignment_id, evidenceId) : null
      if (store && path && fileType) await withStorage(() => store.upload('evidence', path, buf, fileType))
      let out
      try {
        out = await recordEvidence(ctx.sql, recorder(ctx), {
          assignmentId: i.assignment_id,
          evidenceId,
          filename: i.filename,
          fileType,
          size: buf.length,
          hash: sha256(buf),
          bytes: store ? null : buf,
          storagePath: path,
        })
      } catch (e) {
        if (store && path) await discardObject(store, 'evidence', path, 'evidence row failed')
        throw e
      }
      if (!out) {
        if (store && path) await discardObject(store, 'evidence', path, 'assignment no longer editable')
        throw httpError.conflict()
      }
      return created(out)
    },
  }),

  /** A signed URL the browser uploads one file to (Supabase Storage); `{ mode: 'inline' }` without it. */
  'evidence-upload-url': defineAction({
    permission: 'member',
    schema: b['evidence-upload-url'],
    run: async (ctx: SessionContext, i): Promise<EvidenceUploadTarget> => {
      const contentType = resolveEvidenceType(i.filename, i.file_type)
      if (!contentType) throw httpError.unsupportedType()
      if (i.file_size === 0) throw httpError.badRequest('empty_file')
      if (i.file_size > EVIDENCE_MAX_BYTES) throw evidenceTooLarge(i.file_size)
      await editableAssignment(ctx, i.assignment_id, i.expected_version)

      const store = getStorage()
      if (!store) return { mode: 'inline', max_bytes: EVIDENCE_MAX_BYTES }
      const evidenceId = randomUUID()
      const path = evidenceObjectPath(ctx.orgId, i.assignment_id, evidenceId)
      // Recorded first: an upload that is never confirmed is removed by the daily sweep.
      await recordUploadIntent(ctx.sql, { bucket: 'evidence', path, orgId: ctx.orgId, userId: ctx.userId })
      const signed = await withStorage(() => store.signedUploadUrl('evidence', path))
      return {
        mode: 'direct',
        evidence_id: evidenceId,
        upload_url: signed.url,
        content_type: contentType,
        expires_in: SIGNED_UPLOAD_TTL_SECONDS,
        max_bytes: EVIDENCE_MAX_BYTES,
      }
    },
  }),

  /** Read the uploaded object back, check it, hash it, record it. */
  'confirm-evidence-upload': defineAction({
    permission: 'member',
    schema: b['confirm-evidence-upload'],
    run: async (ctx: SessionContext, i) => {
      const store = await withStorage(() => Promise.resolve(requireStorage()))
      await editableAssignment(ctx, i.assignment_id, i.expected_version)
      const already = await ctx.sql`SELECT 1 FROM evidence WHERE id = ${i.evidence_id}`
      if (already.length) throw httpError.conflict('already_recorded')

      // The key is rebuilt from the session's org and the checked assignment, so a
      // caller can only ever confirm an object under their own tenant and item.
      const path = evidenceObjectPath(ctx.orgId, i.assignment_id, i.evidence_id)
      // Only the person who asked for the upload URL may record the object as theirs.
      if (!(await ownsUploadIntent(ctx.sql, path, ctx.orgId, ctx.userId))) throw httpError.notFound('upload_missing')
      const obj = await withStorage(() => store.download('evidence', path))
      // From here the object is either recorded or discarded: the sweep has nothing left to do.
      await clearUploadIntent(ctx.sql, path)
      const type = resolveEvidenceType(i.filename, obj.contentType)
      if (obj.bytes.length === 0 || obj.bytes.length > EVIDENCE_MAX_BYTES || !type) {
        await discardObject(store, 'evidence', path, 'rejected on confirm')
        if (obj.bytes.length === 0) throw httpError.badRequest('empty_file')
        if (!type) throw httpError.unsupportedType()
        throw evidenceTooLarge(obj.bytes.length)
      }
      let out
      try {
        out = await recordEvidence(ctx.sql, recorder(ctx), {
          assignmentId: i.assignment_id,
          evidenceId: i.evidence_id,
          filename: i.filename,
          fileType: type,
          size: obj.bytes.length,
          hash: sha256(obj.bytes),
          bytes: null,
          storagePath: path,
        })
      } catch (e) {
        await discardObject(store, 'evidence', path, 'evidence row failed')
        throw e
      }
      if (!out) {
        await discardObject(store, 'evidence', path, 'assignment no longer editable')
        throw httpError.conflict()
      }
      return created(out)
    },
  }),

  /** Only while the assignment is editable, by someone who may change its data. */
  'remove-evidence': defineAction({
    permission: 'member',
    schema: b['remove-evidence'],
    run: async (ctx: SessionContext, i) => {
      const ev =
        (await ctx.sql`SELECT id, assignment_id FROM evidence WHERE id = ${i.evidence_id} AND org_id = ${ctx.orgId}`) as Array<{
          id: string
          assignment_id: string | null
        }>
      const assignmentId = ev.at(0)?.assignment_id
      if (!assignmentId) throw httpError.notFound()
      const row = await visibleAssignment(ctx.sql, ctx.principal, assignmentId)
      if (!row) throw httpError.notFound()
      assertCanEditData(ctx, row)
      const out = (await ctx.sql`
        WITH upd AS (
          UPDATE question_assignments
             SET evidence_ids = COALESCE((SELECT jsonb_agg(x) FROM jsonb_array_elements(evidence_ids) x WHERE x <> to_jsonb(${i.evidence_id}::text)), '[]'::jsonb),
                 row_version = row_version + 1, last_updated = now()
           WHERE id = ${row.id} AND org_id = ${ctx.orgId} AND status IN ('not_started', 'in_progress', 'rejected')
          RETURNING id, org_id, row_version
        ), del AS (
          DELETE FROM evidence WHERE id = ${i.evidence_id} AND org_id = ${ctx.orgId} AND EXISTS (SELECT 1 FROM upd) RETURNING id, storage_path
        ), aud AS (
          INSERT INTO audit_log (org_id, user_id, action, resource_type, resource_id, details, ip_address)
          SELECT upd.org_id, ${ctx.principal.sub}::uuid, 'assignment.evidence_remove', 'assignment', upd.id,
                 jsonb_build_object('kind', 'evidence', 'evidence_id', ${i.evidence_id}::text), ${ctx.ip || null}
            FROM upd
          RETURNING id
        )
        SELECT (SELECT row_version FROM upd) AS row_version, (SELECT count(*) FROM del)::int AS deleted,
               (SELECT storage_path FROM del) AS storage_path
      `) as Array<{ row_version: number | null; deleted: number; storage_path: string | null }>
      const result = out.at(0)
      if (!result?.row_version) throw httpError.conflict()
      // The row is gone; the object follows (a failure is logged, never surfaced: the file is already unreachable).
      const store = result.storage_path ? getStorage() : null
      if (store && result.storage_path) await discardObject(store, 'evidence', result.storage_path, 'evidence removed')
      return { ok: true, row_version: result.row_version }
    },
  }),

  /** Legacy: create a workflow_tasks row (pre-Nexus API, POST without `action`). */
  'create-task': defineAction({
    permission: 'member',
    schema: b['create-task'],
    run: async (ctx: SessionContext, i) => {
      const rows = await ctx.sql`
        INSERT INTO workflow_tasks (
          org_id, type, title, description, facility_id, data_type, period,
          priority, assigned_to, due_date, submitted_by
        ) VALUES (
          ${ctx.orgId}, ${i.type || 'review'}, ${i.title}, ${i.description || null},
          ${i.facility_id ?? null}, ${i.data_type || null}, ${i.period || null},
          ${i.priority ?? 'medium'}, ${i.assigned_to ?? null}, ${i.due_date || null},
          ${ctx.principal.sub}
        )
        RETURNING *
      `
      return created(rows.at(0))
    },
  }),
} satisfies Registry<SessionContext>
