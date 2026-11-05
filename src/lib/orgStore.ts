import type { PlatformRole } from './rbac'
import { currentLanguageTag } from './api'

/**
 * Live org + assignment store. Everything below hits /api/org on the live
 * backend — no demo fallback, no localStorage. Pages must call `await` and
 * handle loading state.
 */

export type EntityType = 'group' | 'business_unit' | 'subsidiary' | 'plant' | 'office'
export type EntryMode = 'Manual' | 'Calculator'

export interface OrgEntity {
  id: string
  parentId: string | null
  type: EntityType
  name: string
  code?: string
  country?: string
  equity?: number
  industry?: string
  /** 纳入合并范围日期 — data counts from this date (YYYY-MM-DD). */
  includedFrom?: string
  createdAt: string
}

export interface OrgMember {
  id: string
  userId: string | null
  name: string
  email: string
  role: PlatformRole
  entityId: string
  createdAt: string
}

export interface OrgTarget {
  id: string
  framework_id: string
  kind: 'sbti_near_term' | 'sbti_long_term' | 'net_zero' | 'custom'
  label: string
  scope_coverage: string
  baseline_year: number
  baseline_value: number
  baseline_unit: string
  target_year: number
  target_reduction_pct: number
  status: 'committed' | 'validated' | 'achieved' | 'missed'
  validated_by: string | null
  notes: string | null
  created_at: string
  updated_at: string
}

export interface MaterialTopic {
  id: string
  framework_id: string
  topic_name: string
  topic_category: string | null
  linked_gri_codes: string[]
  impact_score: number | null
  financial_score: number | null
  dma_status: 'identified' | 'assessed' | 'material' | 'not_material' | 'pending_review'
  rationale: string | null
  owner_email: string | null
  assessed_at: string | null
  created_at: string
}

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

export interface ReportingPeriod {
  id: string
  framework_id: string
  year: number
  label: string
  status: 'setup' | 'active' | 'locked' | 'published' | 'archived'
  start_date: string | null
  end_date: string | null
  submission_deadline: string | null
  /** 数据截止日 — internal data cut-off; new assignments default their due date to it. */
  data_cutoff?: string | null
  locked_at: string | null
  locked_by: string | null
  published_at: string | null
  published_by: string | null
  publish_hash: string | null
  notes: string | null
  created_at: string
}

export interface AssignmentComment {
  id: string
  assignment_id: string
  author_user_id: string | null
  author_name: string
  author_email: string
  body: string
  kind: 'comment' | 'review_decision' | 'approval_decision' | 'rejection_reason' | 'system'
  parent_comment_id: string | null
  mentioned_user_ids: string[] | null
  is_request_for_review: boolean | null
  resolved_at: string | null
  resolved_by: string | null
  created_at: string
}

export interface AddCommentInput {
  body: string
  kind?: AssignmentComment['kind']
  parent_comment_id?: string
  mentioned_user_emails?: string[]
  is_request_for_review?: boolean
}

export interface Notification {
  id: string
  kind: string
  subject: string
  body: string | null
  route: string | null
  related_assignment_id: string | null
  read_at: string | null
  created_at: string
}

export interface ContentIndexRow {
  id: string
  gri_code: string
  line_item: string
  line_item_zh?: string | null
  section: string
  subsection: string
  /** Simplified Chinese headings (null until the column is seeded). */
  section_zh?: string | null
  subsection_zh?: string | null
  unit: string | null
  reporting_scope: string
  total: number
  approved: number
  in_review: number
  status: 'fully' | 'partially' | 'omitted'
  response_type: ResponseType | null
}

// ── Wire shapes (snake_case from API) → local (camelCase) ──────────

interface EntityWire {
  id: string
  parent_id: string | null
  type: EntityType
  name: string
  code: string | null
  country: string | null
  equity: number | null
  industry: string | null
  included_from?: string | null
  created_at: string
}
function mapEntity(e: EntityWire): OrgEntity {
  return {
    id: e.id, parentId: e.parent_id, type: e.type, name: e.name,
    code: e.code ?? undefined, country: e.country ?? undefined,
    equity: e.equity != null ? Number(e.equity) : undefined, industry: e.industry ?? undefined,
    includedFrom: e.included_from ?? undefined,
    createdAt: e.created_at,
  }
}

interface MemberWire {
  id: string
  user_id: string | null
  entity_id: string
  email: string
  name: string
  role: PlatformRole
  created_at: string
}
function mapMember(m: MemberWire): OrgMember {
  return {
    id: m.id, userId: m.user_id, entityId: m.entity_id,
    email: m.email, name: m.name, role: m.role, createdAt: m.created_at,
  }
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
    entry_modes: (a.entry_modes?.length ? a.entry_modes : ['Manual']),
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

/** API error with the server's status and machine-readable code. */
export class OrgApiError extends Error {
  readonly status: number
  readonly code: string | null
  readonly body: Record<string, unknown>
  constructor(status: number, body: Record<string, unknown>) {
    super(typeof body.error === 'string' ? body.error : `API error ${status}`)
    this.name = 'OrgApiError'
    this.status = status
    this.code = typeof body.code === 'string' ? body.code : null
    this.body = body
  }
}

export function isEditConflict(e: unknown): e is OrgApiError {
  return e instanceof OrgApiError && e.status === 409 && e.code === 'edit_conflict'
}

/** The server's current copy of the assignment carried by a 409, if any. */
export function conflictCurrent(e: unknown): QuestionAssignment | null {
  if (!(e instanceof OrgApiError)) return null
  const cur = e.body.current as AssignmentWire | null | undefined
  return cur ? mapAssignment(cur) : null
}

/** Record a version returned by another endpoint (e.g. evidence upload). */
export function noteAssignmentVersion(id: string, version: number | null | undefined): void {
  if (version != null) versionCache.set(id, Number(version))
}

// ── HTTP helpers ─────────────────────────────────────────────────

async function req<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('aeiforo_token')
  const res = await fetch(`/api${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      // UI language → server-rendered text (anomaly headlines etc.); see src/lib/api.ts.
      'Accept-Language': currentLanguageTag(),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers as Record<string, string> || {}),
    },
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }))
    throw new OrgApiError(res.status, body && typeof body === 'object' ? body : { error: String(body) })
  }
  return res.json()
}

// ── Public API ───────────────────────────────────────────────────

export const orgStore = {
  // Entities
  async listEntities(): Promise<OrgEntity[]> {
    const wire = await req<EntityWire[]>('/org?view=entities')
    return wire.map(mapEntity)
  },
  async addEntity(data: Omit<OrgEntity, 'id' | 'createdAt'>): Promise<OrgEntity> {
    const wire = await req<EntityWire>('/org', {
      method: 'POST',
      body: JSON.stringify({
        action: 'add-entity',
        parent_id: data.parentId, type: data.type, name: data.name,
        code: data.code, country: data.country, equity: data.equity, industry: data.industry,
        included_from: data.includedFrom,
      }),
    })
    return mapEntity(wire)
  },
  async updateEntity(id: string, patch: Partial<Omit<OrgEntity, 'id' | 'createdAt'>>): Promise<void> {
    await req('/org', {
      method: 'POST',
      body: JSON.stringify({
        action: 'update-entity', id,
        name: patch.name, code: patch.code, country: patch.country,
        equity: patch.equity, industry: patch.industry, parent_id: patch.parentId,
        included_from: patch.includedFrom,
      }),
    })
  },
  async removeEntity(id: string): Promise<void> {
    await req('/org', { method: 'POST', body: JSON.stringify({ action: 'remove-entity', id }) })
  },

  // Members
  async listMembers(): Promise<OrgMember[]> {
    const wire = await req<MemberWire[]>('/org?view=members')
    return wire.map(mapMember)
  },
  async addMember(data: Omit<OrgMember, 'id' | 'createdAt'>): Promise<OrgMember> {
    const wire = await req<MemberWire>('/org', {
      method: 'POST',
      body: JSON.stringify({
        action: 'add-member',
        entity_id: data.entityId, email: data.email, name: data.name,
        role: data.role, user_id: data.userId,
      }),
    })
    return mapMember(wire)
  },
  async removeMember(id: string): Promise<void> {
    await req('/org', { method: 'POST', body: JSON.stringify({ action: 'remove-member', id }) })
  },

  // Assignments
  async listAssignments(): Promise<QuestionAssignment[]> {
    const wire = await req<AssignmentWire[]>('/org?view=assignments')
    return wire.map(mapAssignment)
  },
  async myAssignments(): Promise<QuestionAssignment[]> {
    const wire = await req<AssignmentWire[]>('/org?view=my-assignments')
    return wire.map(mapAssignment)
  },
  async addAssignment(data: Omit<QuestionAssignment, 'id' | 'assigned_at' | 'status' | 'last_updated'>): Promise<QuestionAssignment> {
    const wire = await req<AssignmentWire>('/org', {
      method: 'POST',
      body: JSON.stringify({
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
      }),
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
    run.finally(() => { if (writeQueue.get(id) === run) writeQueue.delete(id) }).catch(() => {})
    return run
  },
  async updateAssignmentNow(id: string, patch: Partial<QuestionAssignment>): Promise<QuestionAssignment | null> {
    const wire: Record<string, unknown> = {}
    if (patch.status !== undefined)         wire.status = patch.status
    if (patch.value !== undefined)          wire.value = patch.value
    if (patch.unit !== undefined)           wire.unit = patch.unit
    if (patch.comment !== undefined)        wire.comment = patch.comment
    if (patch.used_mode !== undefined)      wire.used_mode = patch.used_mode
    if (patch.due_date !== undefined)       wire.due_date = patch.due_date
    if (patch.evidence_ids !== undefined)   wire.evidence_ids = patch.evidence_ids
    if (patch.entry_modes !== undefined)    wire.entry_modes = patch.entry_modes
    if (patch.narrative_body !== undefined) wire.narrative_body = patch.narrative_body
    if (patch.formula !== undefined)        wire.formula = patch.formula
    if (patch.reviewerId !== undefined)     wire.reviewer_user_id = patch.reviewerId
    if (patch.approverId !== undefined)     wire.approver_user_id = patch.approverId
    if (patch.owningDepartment !== undefined) wire.owning_department = patch.owningDepartment
    const version = versionCache.get(id) ?? patch.rowVersion
    try {
      const row = await req<AssignmentWire | null>('/org', {
        method: 'POST',
        body: JSON.stringify({ action: 'update-assignment', id, patch: wire, ...(version != null ? { expected_version: version } : {}) }),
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
    return req('/org', { method: 'POST', body: JSON.stringify({ action: 'chase-assignment', id, ...(note ? { note } : {}) }) })
  },
  async removeAssignment(id: string): Promise<void> {
    await req('/org', { method: 'POST', body: JSON.stringify({ action: 'remove-assignment', id }) })
  },

  // Framework enablement (per tenant)
  async listEnabledFrameworks(): Promise<string[]> {
    const wire = await req<Array<{ framework_id: string }>>('/org?view=enabled-frameworks')
    return wire.map(w => w.framework_id)
  },
  async enableFramework(framework_id: string): Promise<void> {
    await req('/org', { method: 'POST', body: JSON.stringify({ action: 'enable-framework', framework_id }) })
  },
  async disableFramework(framework_id: string): Promise<void> {
    await req('/org', { method: 'POST', body: JSON.stringify({ action: 'disable-framework', framework_id }) })
  },
  async setPreferredFramework(framework_id: string): Promise<void> {
    await req('/org', { method: 'POST', body: JSON.stringify({ action: 'set-preferred-framework', framework_id }) })
  },

  // Per-framework progress for dashboards
  async frameworkProgress(): Promise<Array<{ framework_id: string; total: number; approved: number; in_review: number; open: number }>> {
    return req('/org?view=framework-progress')
  },

  // ── SBTi / climate targets ────────────────────────────
  async listTargets(): Promise<OrgTarget[]> {
    return req<OrgTarget[]>('/org?view=targets')
  },
  async upsertTarget(data: Partial<OrgTarget> & Pick<OrgTarget, 'kind' | 'label' | 'baseline_year' | 'baseline_value' | 'target_year' | 'target_reduction_pct'>): Promise<{ id: string }> {
    return req('/org', { method: 'POST', body: JSON.stringify({ action: 'upsert-target', ...data }) })
  },
  async removeTarget(id: string): Promise<void> {
    await req('/org', { method: 'POST', body: JSON.stringify({ action: 'remove-target', id }) })
  },

  // ── Material topics / DMA ─────────────────────────────
  async listMaterialTopics(): Promise<MaterialTopic[]> {
    return req<MaterialTopic[]>('/org?view=material-topics')
  },
  async upsertMaterialTopic(data: Partial<MaterialTopic> & Pick<MaterialTopic, 'topic_name'>): Promise<{ id: string }> {
    return req('/org', { method: 'POST', body: JSON.stringify({ action: 'upsert-material-topic', ...data }) })
  },
  async removeMaterialTopic(id: string): Promise<void> {
    await req('/org', { method: 'POST', body: JSON.stringify({ action: 'remove-material-topic', id }) })
  },

  // ── Reporting periods ─────────────────────────────────
  async listPeriods(): Promise<ReportingPeriod[]> {
    return req<ReportingPeriod[]>('/org?view=periods')
  },
  async createPeriod(data: Partial<ReportingPeriod> & { year: number; label: string }): Promise<{ id: string }> {
    return req('/org', { method: 'POST', body: JSON.stringify({ action: 'create-period', ...data }) })
  },
  async transitionPeriod(id: string, status: ReportingPeriod['status']): Promise<void> {
    await req('/org', { method: 'POST', body: JSON.stringify({ action: 'transition-period', id, status }) })
  },

  // ── Comments ─────────────────────────────────────────
  async listComments(assignmentId: string): Promise<AssignmentComment[]> {
    return req<AssignmentComment[]>(`/org?view=comments&assignment_id=${encodeURIComponent(assignmentId)}`)
  },
  async addComment(
    assignmentId: string,
    bodyOrInput: string | AddCommentInput,
    kind?: AssignmentComment['kind'],
  ): Promise<AssignmentComment> {
    // Back-compat: keep the (id, string, kind?) overload for legacy callers.
    const input: AddCommentInput = typeof bodyOrInput === 'string'
      ? { body: bodyOrInput, kind }
      : bodyOrInput
    return req<AssignmentComment>('/org', {
      method: 'POST',
      body: JSON.stringify({
        action: 'add-comment',
        assignment_id: assignmentId,
        body: input.body,
        kind: input.kind,
        parent_comment_id: input.parent_comment_id,
        mentioned_user_emails: input.mentioned_user_emails,
        is_request_for_review: input.is_request_for_review,
      }),
    })
  },
  async resolveComment(id: string): Promise<void> {
    await req('/org', {
      method: 'POST',
      body: JSON.stringify({ action: 'resolve-comment', id }),
    })
  },
  async reopenComment(id: string): Promise<void> {
    await req('/org', {
      method: 'POST',
      body: JSON.stringify({ action: 'reopen-comment', id }),
    })
  },

  // ── Notifications ────────────────────────────────────
  async listNotifications(): Promise<Notification[]> {
    return req<Notification[]>('/org?view=notifications')
  },
  async unreadNotificationCount(): Promise<number> {
    const r = await req<{ unread: number }>('/org?view=notification-count')
    return r.unread
  },
  async markNotificationRead(id: string | 'all'): Promise<void> {
    await req('/org', { method: 'POST', body: JSON.stringify({ action: 'mark-notification-read', id }) })
  },
  /** Paginated inbox — hits the dedicated /api/notifications endpoint which
   *  supports `limit`, `offset`, and per-kind filtering. */
  async inboxNotifications(opts?: { limit?: number; offset?: number; kind?: string }): Promise<{
    notifications: Notification[]; unread: number; total: number; limit: number; offset: number
  }> {
    const qs = new URLSearchParams()
    if (opts?.limit != null)  qs.set('limit',  String(opts.limit))
    if (opts?.offset != null) qs.set('offset', String(opts.offset))
    if (opts?.kind)           qs.set('kind',   opts.kind)
    const suffix = qs.toString() ? `?${qs}` : ''
    return req(`/notifications${suffix}`)
  },
  async markAllNotificationsRead(): Promise<void> {
    await req('/notifications', { method: 'POST', body: JSON.stringify({ action: 'mark-all-read' }) })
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
    return req('/org', {
      method: 'POST',
      body: JSON.stringify({ action: 'bulk-add-assignments', ...input }),
    })
  },

  // ── GDPR data export ───────────────────────────────────
  /** Trigger a browser download of the workspace data export zip. */
  downloadDataExport(): Promise<void> {
    const token = localStorage.getItem('aeiforo_token') ?? ''
    return (async () => {
      const res = await fetch('/api/admin/export', { headers: { Authorization: `Bearer ${token}` } })
      if (!res.ok) {
        const body = await res.json().catch(() => ({ error: res.statusText }))
        throw new Error(body.error || `API error ${res.status}`)
      }
      const blob = await res.blob()
      const disposition = res.headers.get('Content-Disposition') ?? ''
      const m = /filename="?([^";]+)"?/i.exec(disposition)
      const filename = m?.[1] ?? `aeiforo-export-${Date.now()}.zip`
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    })()
  },

  // ── Activity data (calculator persistence) ─────────────
  async saveActivityData(payload: {
    facility_id: string
    period_year: number
    period_month: number
    scope: 1 | 2 | 3
    category: string
    subcategory?: string
    fuel_type?: string
    activity_value: number
    activity_unit: string
    emission_factor?: number
    ef_source?: string
    co2e_tonnes: number
    co2?: number
    ch4?: number
    n2o?: number
    notes?: string
    source_calculator_id?: string
    source_method_id?: string
  }): Promise<{ id: string }> {
    return req('/activity-data', { method: 'POST', body: JSON.stringify(payload) })
  },

  // ── Content Index ────────────────────────────────────
  async contentIndex(frameworkId: string = 'gri'): Promise<ContentIndexRow[]> {
    return req<ContentIndexRow[]>(`/org?view=content-index&framework_id=${encodeURIComponent(frameworkId)}`)
  },

  // ── Historical values (for variance checks on review) ──
  async historical(questionId: string): Promise<Array<{ year: number; value: number; source_report: string }>> {
    // Neon returns NUMERIC columns as strings. Coerce to real numbers here so
    // every caller can trust the type and not crash on `.toFixed()`.
    const res = await fetch(`/api/workflow?view=historical&question_id=${encodeURIComponent(questionId)}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('aeiforo_token') ?? ''}` },
    })
    if (!res.ok) return []
    const raw = await res.json() as Array<{ year: number; value: string | number; source_report: string }>
    return raw.map(r => ({ year: Number(r.year), value: Number(r.value), source_report: r.source_report }))
  },

  // Utility — tree helpers that operate on a pre-loaded entity set
  descendantIds(entities: OrgEntity[], entityId: string): string[] {
    const out = new Set<string>([entityId])
    let changed = true
    while (changed) {
      changed = false
      for (const e of entities) {
        if (e.parentId && out.has(e.parentId) && !out.has(e.id)) {
          out.add(e.id); changed = true
        }
      }
    }
    return Array.from(out)
  },
  pathOf(entities: OrgEntity[], entityId: string): OrgEntity[] {
    const byId = new Map(entities.map(e => [e.id, e]))
    const out: OrgEntity[] = []
    let cur = byId.get(entityId)
    while (cur) {
      out.unshift(cur)
      cur = cur.parentId ? byId.get(cur.parentId) : undefined
    }
    return out
  },
  membersForEntity(entities: OrgEntity[], members: OrgMember[], entityId: string): OrgMember[] {
    const ids = new Set(orgStore.descendantIds(entities, entityId))
    return members.filter(m => ids.has(m.entityId))
  },

  // ── Reports ────────────────────────────────────────────────
  /** Files published from locked report versions (api/reports). The report lifecycle client is src/features/reports/api.ts. */
  async listPublishedReports(): Promise<PublishedReport[]> {
    return req<PublishedReport[]>('/reports?view=artifacts')
  },

  // ── Assurance ──────────────────────────────────────────────
  async listAssuranceRequests(period_id?: string): Promise<AssuranceRequest[]> {
    const qs = period_id ? `&period_id=${encodeURIComponent(period_id)}` : ''
    return req<AssuranceRequest[]>(`/org?view=assurance-requests${qs}`)
  },
  async requestAssurance(payload: {
    period_id: string
    auditor_email: string
    auditor_name?: string
    auditor_firm?: string
    opinion_type?: 'limited' | 'reasonable'
    isae_reference?: string
    notes?: string
  }): Promise<{ id: string; upload_token: string }> {
    return req('/org', {
      method: 'POST',
      body: JSON.stringify({ action: 'request-assurance', ...payload }),
    })
  },
  async withdrawAssurance(id: string): Promise<void> {
    await req('/org', { method: 'POST', body: JSON.stringify({ action: 'withdraw-assurance', id }) })
  },
  async rotateAssuranceToken(id: string): Promise<{ upload_token: string }> {
    return req('/org', { method: 'POST', body: JSON.stringify({ action: 'rotate-upload-token', id }) })
  },
  async getAssuranceUploadLink(id: string): Promise<{ upload_token: string }> {
    return req(`/org?view=assurance-upload-link&id=${encodeURIComponent(id)}`)
  },

  // ── Historical reference & anomalies ────────────────────────
  async historicalReference(questionnaire_item_id: string, entity_id?: string): Promise<HistoricalReference> {
    const q = entity_id ? `&entity_id=${encodeURIComponent(entity_id)}` : ''
    return req<HistoricalReference>(`/org?view=historical-reference&questionnaire_item_id=${encodeURIComponent(questionnaire_item_id)}${q}`)
  },
  async anomalyScan(scope: AnomalyScope = 'role', opts: { includeSuppressed?: boolean; limit?: number } = {}): Promise<AnomalyScanResult> {
    const qs = new URLSearchParams()
    qs.set('view', 'anomaly-scan')
    qs.set('scope', scope)
    if (opts.includeSuppressed) qs.set('include_suppressed', '1')
    if (opts.limit) qs.set('limit', String(opts.limit))
    const raw = await req<Partial<AnomalyScanResult>>(`/org?${qs.toString()}`)
    // Older API responses sometimes omit `summary` when there are no
    // assignments — normalise to the full shape so callers can safely
    // read .summary.critical / .summary.by_type.
    return {
      anomalies: raw.anomalies ?? [],
      total: raw.total ?? 0,
      summary: {
        total: raw.summary?.total ?? 0,
        critical: raw.summary?.critical ?? 0,
        warn: raw.summary?.warn ?? 0,
        info: raw.summary?.info ?? 0,
        suppressed_total: raw.summary?.suppressed_total ?? 0,
        by_type: raw.summary?.by_type ?? ({} as AnomalyScanResult['summary']['by_type']),
      },
    }
  },
  async suppressAnomaly(assignment_id: string, anomaly_type: string, reason: string): Promise<void> {
    await req('/org', { method: 'POST', body: JSON.stringify({ action: 'suppress-anomaly', assignment_id, anomaly_type, reason }) })
  },
  async restoreAnomaly(assignment_id: string, anomaly_type: string): Promise<void> {
    await req('/org', { method: 'POST', body: JSON.stringify({ action: 'restore-anomaly', assignment_id, anomaly_type }) })
  },

  // ── Saved views ──────────────────────────────────────────────
  async listSavedViews(page: string): Promise<SavedView[]> {
    return req<SavedView[]>(`/org?view=saved-views&page=${encodeURIComponent(page)}`)
  },
  async saveView(input: { page: string; name: string; filters: unknown; is_shared?: boolean; is_default?: boolean }): Promise<SavedView> {
    return req<SavedView>('/org', { method: 'POST', body: JSON.stringify({ action: 'save-view', ...input }) })
  },
  async deleteSavedView(id: string): Promise<void> {
    await req('/org', { method: 'POST', body: JSON.stringify({ action: 'delete-saved-view', id }) })
  },

  // ── Anomaly status ───────────────────────────────────────────
  async updateAnomalyStatus(anomaly_key: string, status: AnomalyStatusValue, note?: string): Promise<void> {
    await req('/org', { method: 'POST', body: JSON.stringify({ action: 'update-anomaly-status', anomaly_key, status, note: note ?? null }) })
  },

  // ── Materiality — finalize verdict ───────────────────────────
  // Locks in is_material / dma_status across every assessed topic. Returns
  // material vs not_material counts so the UI can show a confirmation toast.
  async finalizeMateriality(): Promise<{ material_count: number; not_material_count: number }> {
    return req<{ ok: boolean; material_count: number; not_material_count: number }>('/org', {
      method: 'POST',
      body: JSON.stringify({ action: 'finalize-materiality' }),
    })
  },

  // ── Emission factors — admin CRUD via /api/emission-factors ──
  /**
   * List factors with the org's preference applied: each (scope, category,
   * fuel_or_activity, region) group lists its `preferred` row first. China-market
   * orgs prefer official MEE / GB/T factors for CN regions over IEA.
   * `preferredOnly` returns one row per group.
   */
  async listEmissionFactors(params: {
    scope?: 1 | 2 | 3
    category?: string
    region?: string
    source?: string
    preferredOnly?: boolean
  } = {}): Promise<PreferredEmissionFactor[]> {
    const q = new URLSearchParams()
    if (params.scope) q.set('scope', String(params.scope))
    if (params.category) q.set('category', params.category)
    if (params.region) q.set('region', params.region)
    if (params.source) q.set('source', params.source)
    if (params.preferredOnly) q.set('preferred_only', '1')
    const qs = q.toString()
    return req<PreferredEmissionFactor[]>(`/emission-factors${qs ? `?${qs}` : ''}`)
  },

  // Soft-deletes (is_active = false) so historical activity_data references
  // remain intact. Admin-only on the server.
  async deleteEmissionFactor(id: string): Promise<void> {
    const token = localStorage.getItem('aeiforo_token')
    const res = await fetch(`/api/emission-factors?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: res.statusText }))
      throw new Error(body.error || `Delete failed (${res.status})`)
    }
  },

  async createEmissionFactor(data: {
    scope: 1 | 2 | 3
    category: string
    subcategory?: string | null
    fuel_or_activity: string
    region?: string
    unit: string
    co2e_per_unit: number
    source: string
    source_version?: string | null
    valid_from: string
    valid_to?: string | null
    notes?: string | null
  }): Promise<{ id: string }> {
    const token = localStorage.getItem('aeiforo_token')
    const res = await fetch('/api/emission-factors', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(data),
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: res.statusText }))
      throw new Error(body.error || `Create failed (${res.status})`)
    }
    return res.json()
  },

  // ── ESG Data Standard ────────────────────────────────────────
  async disclosureStandard(framework_id?: string): Promise<DisclosureStandard[]> {
    const qs = framework_id ? `&framework_id=${encodeURIComponent(framework_id)}` : ''
    return req<DisclosureStandard[]>(`/org?view=disclosure-standard${qs}`)
  },
}

export interface SavedView {
  id: string
  page: string
  name: string
  filters: unknown
  is_default: boolean
  is_shared: boolean
  user_id: string
  owned_by_me: boolean
  created_at: string
  updated_at: string
}

export type AnomalyStatusValue = 'open' | 'investigating' | 'resolved' | 'dismissed'

export interface DisclosureStandard {
  gri_code: string
  line_item: string
  line_item_zh?: string | null
  section: string | null
  subsection: string | null
  /** Simplified Chinese headings (null until the column is seeded). */
  section_zh?: string | null
  subsection_zh?: string | null
  unit: string | null
  framework_id: string
  definition: string | null
  calc_method: string | null
  cadence: 'daily' | 'monthly' | 'quarterly' | 'annual' | null
  data_owner_role: string | null
  reviewer_role: string | null
  approver_role: string | null
  cells: number
}

export type AnomalySeverity = 'info' | 'warn' | 'critical'
export type AnomalyType =
  | 'yoy_spike' | 'magnitude_jump' | 'z_score_outlier' | 'trend_break'
  | 'unit_change' | 'missing_evidence' | 'late_submission' | 'narrative_gap' | 'peer_deviation'
export type AnomalyScope = 'role' | 'mine' | 'all'

export interface Anomaly {
  id: string
  assignment_id: string
  entity_id: string
  entity_name: string
  gri_code: string
  line_item: string
  line_item_zh?: string | null
  anomaly_type: AnomalyType
  severity: AnomalySeverity
  headline: string
  detail: string
  /** i18n key prefix used to render headline/detail server-side, e.g. 'anomaly.yoy_spike'. */
  code?: string
  /** Interpolation values for `code` (lets a client re-template in another language). */
  params?: Record<string, string | number | null>
  current: number | null
  prior: number | null
  prior_year: number | null
  delta_pct: number | null
  z_score: number | null
  status: string
  due_date: string | null
  last_updated: string | null
  suppressed?: { by: string; reason: string; at: string }
}

export interface AnomalyScanResult {
  anomalies: Anomaly[]
  total: number
  summary: {
    total: number
    critical: number
    warn: number
    info: number
    suppressed_total: number
    by_type: Record<AnomalyType, number>
  }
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

/** A file published from a locked report version (GET /api/reports?view=artifacts). */
export interface PublishedReport {
  id: string
  report_id: string | null
  period_id: string
  framework_id: string
  version: number
  label: string | null
  report_title: string | null
  pdf_sha256: string
  content_sha256: string | null
  verification_token: string
  published_at: string
  locale: string | null
}

export interface AssuranceRequest {
  id: string
  period_id: string
  auditor_name: string | null
  auditor_email: string
  auditor_firm: string | null
  opinion_type: 'limited' | 'reasonable' | null
  isae_reference: string | null
  signed_by: string | null
  signed_at: string | null
  status: 'pending' | 'signed' | 'rejected' | 'withdrawn'
  requested_at: string
  has_upload_link: boolean
  statement_sha256: string | null
  notes: string | null
}

/** Auditor upload — no auth, uses one-shot upload_token. */
export async function submitAssuranceStatement(payload: {
  upload_token: string
  signed_by: string
  opinion_type: 'limited' | 'reasonable'
  auditor_firm?: string
  isae_reference?: string
  notes?: string
  statement_pdf_b64?: string
}): Promise<{ ok: boolean }> {
  const res = await fetch('/api/org', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'submit-assurance-statement', ...payload }),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }))
    throw new Error(body.error || `API error ${res.status}`)
  }
  return res.json()
}

/** Row from GET /api/emission-factors with the org-specific preference flag. */
export interface PreferredEmissionFactor {
  id: string
  scope: number
  category: string
  subcategory: string | null
  fuel_or_activity: string
  region: string
  unit: string
  co2e_per_unit: number | string
  co2_per_unit: number | string | null
  ch4_per_unit: number | string | null
  n2o_per_unit: number | string | null
  source: string
  source_version: string | null
  valid_from: string
  valid_to: string | null
  notes: string | null
  is_active: boolean
  created_at: string
  /** The row to use for its (scope, category, fuel_or_activity, region) group. */
  preferred: boolean
}
