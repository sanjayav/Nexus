/**
 * Who may see or change an assignment's evidence (/api/workflow).
 *
 *   visible   the assignment's entity is in the caller's collection scope, or
 *             the caller is its assignee, named reviewer or named approver;
 *   editable  visible, and the assignment FSM lets this caller change its
 *             data now (shared/workflow/assignmentFsm.ts canEditData), and the
 *             row version is the one the client last saw.
 *
 * Anything the caller may not see answers 404, never 403, so ids of other
 * tenants and other scopes are not confirmed.
 */
import { AppError, httpError } from '../http/errors.js'
import type { SessionContext, BaseContext, Handled } from '../http/context.js'
import type { Sql } from '../platform/db.js'
import {
  StorageError,
  StorageNotConfiguredError,
  SIGNED_DOWNLOAD_TTL_SECONDS,
  EVIDENCE_MAX_BYTES,
  requireStorage,
} from '../platform/storage.js'
import { loadAssignmentRow } from '../collection/collection.js'
import { resolveScope, entityInScope } from '../collection/scope.js'
import { canEditData, type AssignmentFacts } from '../../shared/workflow/assignmentFsm.js'

export type AssignmentRow = NonNullable<Awaited<ReturnType<typeof loadAssignmentRow>>>

/** A caller of the evidence views: a session principal, or the user a download ticket stands for. */
export interface Viewer {
  sub: string
  org: string
  email: string
  roleSlugs: Set<string>
}

export async function visibleAssignment(sql: Sql, who: Viewer, id: string): Promise<AssignmentRow | null> {
  const row = await loadAssignmentRow(sql, who.org, id)
  if (!row) return null
  const scope = await resolveScope(sql, who.org, { id: who.sub, email: who.email }, who.roleSlugs)
  // An account without an email (WeCom / DingTalk / phone) is matched by user id only.
  const assigneeEmail = (row.assignee_email as string | null)?.toLowerCase()
  const mine = row.assignee_user_id === who.sub || (!!who.email && assigneeEmail === who.email.toLowerCase())
  if (!(
    entityInScope(scope, row.entity_id) ||
    mine ||
    row.reviewer_user_id === who.sub ||
    row.approver_user_id === who.sub
  ))
    return null
  return row
}

const factsOf = (row: AssignmentRow): AssignmentFacts => ({
  status: row.status as AssignmentFacts['status'],
  assigneeUserId: row.assignee_user_id,
  assigneeEmail: row.assignee_email,
  preparedBy: row.prepared_by,
  submittedBy: row.submitted_by,
  lastTransition: row.last_transition,
})

/** Throw the FSM's refusal (409 illegal_transition, 403 forbidden, …) unless the caller may change the data. */
export function assertCanEditData(ctx: SessionContext, row: AssignmentRow): void {
  const d = canEditData(factsOf(row), {
    userId: ctx.principal.sub,
    email: ctx.principal.email,
    permissions: ctx.principal.permissions,
  })
  if (!d.ok) throw new AppError(d.status, d.code, { log: d.message })
}

/** The assignment if the caller may attach evidence to it right now; otherwise the refusal is thrown. */
export async function editableAssignment(
  ctx: SessionContext,
  assignmentId: string,
  expectedVersion?: number,
): Promise<AssignmentRow> {
  const row = await visibleAssignment(ctx.sql, ctx.principal, assignmentId)
  if (!row) throw httpError.notFound()
  assertCanEditData(ctx, row)
  if (expectedVersion !== undefined && expectedVersion !== row.row_version) throw httpError.conflict('edit_conflict')
  return row
}

export interface EvidenceFileRow {
  filename: string
  file_type: string | null
  file_bytes: Buffer | Uint8Array | null
  storage_path: string | null
  assignment_id: string | null
}

/** An evidence file the caller may open: assignment evidence (org + scope), or a legacy file on one of the org's data values. */
export async function findEvidenceFile(sql: Sql, who: Viewer, evidenceId: string): Promise<EvidenceFileRow | null> {
  const rows = (await sql`
    SELECT e.filename, e.file_type, e.file_bytes, e.storage_path, e.assignment_id
      FROM evidence e
      LEFT JOIN data_value dv ON dv.id = e.data_value_id
      LEFT JOIN users eu ON eu.id = dv.entered_by
      LEFT JOIN reporting_year ry ON ry.id = dv.reporting_year_id
     WHERE e.id = ${evidenceId}
       AND (e.org_id = ${who.org}
            OR (e.org_id IS NULL AND COALESCE((to_jsonb(dv) ->> 'org_id')::uuid, eu.org_id, ry.organisation_id) = ${who.org}))
  `) as EvidenceFileRow[]
  const f = rows.at(0)
  if (!f || (!f.file_bytes && !f.storage_path)) return null
  if (f.assignment_id && !(await visibleAssignment(sql, who, f.assignment_id))) return null
  return f
}

/** Stream a database-held file, or redirect to a 60-second signed URL for one in Supabase Storage. */
export async function sendEvidenceFile(ctx: BaseContext, f: EvidenceFileRow): Promise<Handled> {
  ctx.header('Cache-Control', 'private, no-store')
  ctx.header('Referrer-Policy', 'no-referrer')
  if (f.storage_path) {
    return ctx.send.redirect(
      await withStorage(() =>
        requireStorage().signedDownloadUrl('evidence', f.storage_path as string, {
          expiresIn: SIGNED_DOWNLOAD_TTL_SECONDS,
          downloadAs: f.filename,
        }),
      ),
    )
  }
  return ctx.send.file({
    bytes: f.file_bytes ?? Buffer.alloc(0),
    contentType: f.file_type || 'application/octet-stream',
    filename: f.filename,
  })
}

/** 413 too_large for an evidence file of `bytes` bytes (the limit travels with it). */
export const evidenceTooLarge = (bytes: number): AppError =>
  httpError.tooLarge('too_large', { details: { size: bytes, max_bytes: EVIDENCE_MAX_BYTES } })

/**
 * Run a storage call with the evidence error contract: a missing uploaded
 * object is 404 upload_missing, an oversized one 413 too_large, a refused type
 * 415 unsupported_type; anything else is the storage's own public form
 * (503 storage_unavailable). Provider detail goes to the log only.
 */
export async function withStorage<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call()
  } catch (e) {
    if (e instanceof StorageError) {
      if (e.code === 'not_found') throw httpError.notFound('upload_missing', { log: e.message })
      if (e.code === 'too_large') throw evidenceTooLarge(EVIDENCE_MAX_BYTES + 1)
      if (e.code === 'unsupported_type') throw httpError.unsupportedType('unsupported_type', { log: e.message })
      throw e.toAppError()
    }
    if (e instanceof StorageNotConfiguredError) throw e.toAppError()
    throw e
  }
}
