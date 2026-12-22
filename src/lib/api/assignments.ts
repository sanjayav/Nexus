/**
 * Disclosure assignments (api/org assignment actions): who answers which
 * question for which entity, the values and narratives they enter, bulk
 * assignment, chasing (催办) and historical references.
 *
 * Optimistic concurrency: every assignment row carries `row_version`; data
 * edits send the last version this tab saw and a stale write is refused with
 * 409 `edit_conflict` (isEditConflict / conflictCurrent). Writes to the same
 * assignment are serialised.
 */
import { ApiError, request } from '../http/client'

export type EntryMode = 'Manual' | 'Calculator'

export type ResponseType = 'numeric' | 'narrative' | 'table' | 'file'

export interface QuestionAssignment {
  id: string
  framework_id: string
  questionId: string
  gri_code: string
  line_item: string
  line_item_zh?: string | null
  entityId: string
  assigneeId: string | null
  assigneeName: string
  assigneeEmail: string
  entry_modes: EntryMode[]
  used_mode?: EntryMode | null
  due_date: string | null
  assigned_by: string
  assigned_at: string
  status: 'not_started' | 'in_progress' | 'submitted' | 'reviewed' | 'approved' | 'rejected'
  value?: number | null
  unit?: string | null
  comment?: string
  evidence_ids?: string[]
  response_type?: ResponseType
  narrative_body?: string | null
  period_id?: string | null
  disclosure_position?: string | null
  last_updated?: string
  /** Server-computed: due_date is past AND status isn't through review/approval. */
  is_overdue?: boolean
  /** Excel-style formula text (e.g. "=SUM(D2:D5)"). Null/undefined when the
   *  cell holds a plain numeric `value`. The server stores both. */
  formula?: string | null
  /** Named reviewer / approver (RACI). Null = anyone whose scope covers the entity. */
  reviewerId?: string | null
  reviewerName?: string | null
  approverId?: string | null
  approverName?: string | null
  /** 归口部门 — functional department that owns the figure. */
  owningDepartment?: string | null
  /** Optimistic-concurrency version; sent back on every data edit. */
  rowVersion?: number
  submitted_at?: string | null
  reviewed_at?: string | null
  approved_at?: string | null
  /** Current approval record (what reports cite) and its content hash. */
  approvalId?: string | null
  approvalHash?: string | null
  /** What the caller may do now (computed by the server's state machine). */
  canReview?: boolean
  canApprove?: boolean
  canEdit?: boolean
}

export interface HistoricalReference {
  meta: {
    id: string
    gri_code: string
    line_item: string
    line_item_zh?: string | null
    unit: string | null
    section: string | null
    subsection: string | null
    reporting_scope: string | null
    target_fy2026: number | null
    definition?: string | null
    calc_method?: string | null
    cadence?: string | null
    data_owner_role?: string | null
    reviewer_role?: string | null
    approver_role?: string | null
  }
  history: Array<{ year: number; value: number; source_report: string | null; confidence_score: number | null }>
  peers: Array<{ entity_id: string; entity_name: string; value: number }>
}

interface AssignmentWire {
  id: string
  framework_id: string
  question_id: string
  gri_code: string
  line_item: string
  line_item_zh?: string | null
  unit: string | null
  entity_id: string
  assignee_email: string
  assignee_name: string
  assignee_user_id: string | null
  entry_modes: EntryMode[]
  used_mode: EntryMode | null
  due_date: string | null
  status: QuestionAssignment['status']
  value: number | null
  comment: string | null
  evidence_ids: string[] | null
  response_type: ResponseType | null
  narrative_body: string | null
  period_id: string | null
  disclosure_position: string | null
  assigned_by: string
  assigned_at: string
  last_updated: string
  is_overdue?: boolean
  formula: string | null
  reviewer_user_id?: string | null
  reviewer_name?: string | null
  approver_user_id?: string | null
  approver_name?: string | null
  owning_department?: string | null
  row_version?: number
  submitted_at?: string | null
  reviewed_at?: string | null
  approved_at?: string | null
  approval_id?: string | null
  approval_hash?: string | null
  can_review?: boolean
  can_approve?: boolean
  can_edit?: boolean
}
function mapAssignment(a: AssignmentWire): QuestionAssignment {
  if (a.row_version != null) versionCache.set(a.id, Number(a.row_version))
  return {
    id: a.id,
    framework_id: a.framework_id,
    questionId: a.question_id,
    gri_code: a.gri_code,
    line_item: a.line_item,
    line_item_zh: a.line_item_zh ?? null,
    unit: a.unit,
    entityId: a.entity_id,
    assigneeEmail: a.assignee_email,
    assigneeName: a.assignee_name,
    assigneeId: a.assignee_user_id,
    entry_modes: a.entry_modes?.length ? a.entry_modes : ['Manual'],
    used_mode: a.used_mode,
    due_date: a.due_date,
    status: a.status,
    value: a.value != null ? Number(a.value) : null,
    comment: a.comment ?? undefined,
    evidence_ids: a.evidence_ids ?? [],
    response_type: a.response_type ?? 'numeric',
    narrative_body: a.narrative_body,
    period_id: a.period_id,
    disclosure_position: a.disclosure_position,
    assigned_by: a.assigned_by,
    assigned_at: a.assigned_at,
    last_updated: a.last_updated,
    is_overdue: a.is_overdue ?? false,
    formula: a.formula ?? null,
    reviewerId: a.reviewer_user_id ?? null,
    reviewerName: a.reviewer_name ?? null,
    approverId: a.approver_user_id ?? null,
    approverName: a.approver_name ?? null,
    owningDepartment: a.owning_department ?? null,
    rowVersion: a.row_version != null ? Number(a.row_version) : undefined,
    submitted_at: a.submitted_at ?? null,
    reviewed_at: a.reviewed_at ?? null,
    approved_at: a.approved_at ?? null,
    approvalId: a.approval_id ?? null,
    approvalHash: a.approval_hash ?? null,
    canReview: a.can_review ?? false,
    canApprove: a.can_approve ?? false,
    canEdit: a.can_edit ?? false,
  }
}

/**
 * Last row_version seen per assignment. Every data edit sends it back so the
 * server can refuse a stale write (409 edit_conflict) instead of silently
 * overwriting someone else's figures.
 */
const versionCache = new Map<string, number>()
/** Writes to one assignment run one after another (each needs the previous version). */
const writeQueue = new Map<string, Promise<unknown>>()

/** A 409 `edit_conflict`: someone saved this assignment since this tab loaded it. */
export function isEditConflict(e: unknown): e is ApiError {
  return e instanceof ApiError && e.status === 409 && e.code === 'edit_conflict'
}

/** The server's current copy of the assignment carried by a 409, if any. */
export function conflictCurrent(e: unknown): QuestionAssignment | null {
  if (!(e instanceof ApiError)) return null
  const cur = e.details.current as AssignmentWire | null | undefined
  return cur ? mapAssignment(cur) : null
}

/** Record a version returned by another endpoint (e.g. evidence upload). */
export function noteAssignmentVersion(id: string, version: number | null | undefined): void {
  if (version != null) versionCache.set(id, Number(version))
}

export const assignmentsApi = {
  async listAssignments(): Promise<QuestionAssignment[]> {
    const wire = await request<AssignmentWire[]>('/org?view=assignments')
    return wire.map(mapAssignment)
  },
  async myAssignments(): Promise<QuestionAssignment[]> {
    const wire = await request<AssignmentWire[]>('/org?view=my-assignments')
    return wire.map(mapAssignment)
  },
  async addAssignment(
    data: Omit<QuestionAssignment, 'id' | 'assigned_at' | 'status' | 'last_updated'>,
  ): Promise<QuestionAssignment> {
    const wire = await request<AssignmentWire>('/org', {
      method: 'POST',
      json: {
        action: 'add-assignment',
        framework_id: data.framework_id,
        question_id: data.questionId,
        gri_code: data.gri_code,
        line_item: data.line_item,
        unit: data.unit,
        entity_id: data.entityId,
        assignee_email: data.assigneeEmail,
        assignee_name: data.assigneeName,
        assignee_user_id: data.assigneeId,
        entry_modes: data.entry_modes,
        due_date: data.due_date,
        assigned_by: data.assigned_by,
        response_type: data.response_type,
        period_id: data.period_id,
        reviewer_user_id: data.reviewerId ?? undefined,
        approver_user_id: data.approverId ?? undefined,
        owning_department: data.owningDepartment ?? undefined,
      },
    })
    return mapAssignment(wire)
  },
  /**
   * Patch an assignment. Data edits carry the last version this tab saw; a
   * stale one throws OrgApiError 409 `edit_conflict` (see conflictCurrent).
   * Writes to the same id are serialised. Resolves with the server's row.
   */
  updateAssignment(id: string, patch: Partial<QuestionAssignment>): Promise<QuestionAssignment | null> {
    const prev = writeQueue.get(id) ?? Promise.resolve()
    const run = prev.catch(() => {}).then(() => this.updateAssignmentNow(id, patch))
    writeQueue.set(id, run)
    run
      .finally(() => {
        if (writeQueue.get(id) === run) writeQueue.delete(id)
      })
      .catch(() => {})
    return run
  },
  async updateAssignmentNow(id: string, patch: Partial<QuestionAssignment>): Promise<QuestionAssignment | null> {
    const wire: Record<string, unknown> = {}
    if (patch.status !== undefined) wire.status = patch.status
    if (patch.value !== undefined) wire.value = patch.value
    if (patch.unit !== undefined) wire.unit = patch.unit
    if (patch.comment !== undefined) wire.comment = patch.comment
    if (patch.used_mode !== undefined) wire.used_mode = patch.used_mode
    if (patch.due_date !== undefined) wire.due_date = patch.due_date
    if (patch.evidence_ids !== undefined) wire.evidence_ids = patch.evidence_ids
    if (patch.entry_modes !== undefined) wire.entry_modes = patch.entry_modes
    if (patch.narrative_body !== undefined) wire.narrative_body = patch.narrative_body
    if (patch.formula !== undefined) wire.formula = patch.formula
    if (patch.reviewerId !== undefined) wire.reviewer_user_id = patch.reviewerId
    if (patch.approverId !== undefined) wire.approver_user_id = patch.approverId
    if (patch.owningDepartment !== undefined) wire.owning_department = patch.owningDepartment
    const version = versionCache.get(id) ?? patch.rowVersion
    try {
      const row = await request<AssignmentWire | null>('/org', {
        method: 'POST',
        json: {
          action: 'update-assignment',
          id,
          patch: wire,
          ...(version != null ? { expected_version: version } : {}),
        },
      })
      return row ? mapAssignment(row) : null
    } catch (e) {
      // Keep the cache on the server's version so the user's retry is a deliberate overwrite.
      conflictCurrent(e)
      throw e
    }
  },
  /** 催办 — remind whoever is holding the item up (at most once per 24 h per item). */
  async chaseAssignment(id: string, note?: string): Promise<{ ok: true; recipients: string[] }> {
    return request('/org', { method: 'POST', json: { action: 'chase-assignment', id, ...(note ? { note } : {}) } })
  },
  async removeAssignment(id: string): Promise<void> {
    await request('/org', { method: 'POST', json: { action: 'remove-assignment', id } })
  },

  // ── Bulk assignment ────────────────────────────────────
  async bulkAssign(input: {
    framework_id: string
    entity_id?: string
    filter?: { sections?: string[]; gri_codes?: string[] }
    assignee_email: string
    assignee_name: string
    due_date?: string
    entry_modes?: string[]
    reviewer_email?: string
    approver_email?: string
    reviewer_user_id?: string | null
    approver_user_id?: string | null
    owning_department?: string | null
  }): Promise<{ ok: boolean; totalCreated: number; totalSkipped: number; notificationSent: boolean }> {
    return request('/org', {
      method: 'POST',
      json: { action: 'bulk-add-assignments', ...input },
    })
  },

  /** Prior-year values of a question, for variance checks on review. Empty when unavailable. */
  async historical(questionId: string): Promise<Array<{ year: number; value: number; source_report: string }>> {
    // Postgres NUMERIC columns arrive as strings: coerce so callers can trust the type.
    try {
      const raw = await request<Array<{ year: number; value: string | number; source_report: string }>>(
        `/workflow?view=historical&question_id=${encodeURIComponent(questionId)}`,
      )
      return raw.map((r) => ({ year: Number(r.year), value: Number(r.value), source_report: r.source_report }))
    } catch {
      return []
    }
  },
  // ── Historical reference & anomalies ────────────────────────
  async historicalReference(questionnaire_item_id: string, entity_id?: string): Promise<HistoricalReference> {
    const q = entity_id ? `&entity_id=${encodeURIComponent(entity_id)}` : ''
    return request<HistoricalReference>(
      `/org?view=historical-reference&questionnaire_item_id=${encodeURIComponent(questionnaire_item_id)}${q}`,
    )
  },
}
