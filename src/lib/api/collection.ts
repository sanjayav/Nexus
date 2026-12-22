/**
 * Data collection (api/workflow, api/blockchain trail, api/concept-mappings):
 * the questionnaire catalogue, evidence files, approved values and assignment
 * history, and linked-data concept mappings.
 */
import { request, uploadToSignedUrl } from '../http/client'

export interface NexusQuestionnaireItem {
  id: string
  section: string
  subsection: string
  /** Chinese section / subsection names, when the framework provides them. Display via itemSectionLabel(). */
  section_zh?: string | null
  subsection_zh?: string | null
  gri_code: string
  line_item: string
  /** Simplified Chinese wording, when the framework provides it. Display via itemLabel(). */
  line_item_zh?: string | null
  unit: string | null
  scope_split: string | null
  default_workflow_role: 'AUTO' | 'FM' | 'SO' | 'TL'
  entry_mode_default: 'Manual' | 'Calculator' | 'Connector'
  target_fy2026: number | null
  footnote_refs: string[]
  reporting_scope: 'group' | 'jv'
}

export interface NexusHistoricalPoint {
  year: number
  scope_key: string | null
  value: number
  source_report: string
  confidence_score: number
}

export interface NexusDataValue {
  id: string
  questionnaire_item_id: string
  reporting_year_id: string
  facility_id: string | null
  scope_key: string | null
  value: number | null
  unit: string | null
  entry_mode: 'Manual' | 'Calculator' | 'Connector' | null
  status: 'not_started' | 'draft' | 'submitted' | 'reviewed' | 'approved' | 'rejected' | 'published'
  value_hash: string | null
  comment: string | null
  entered_by: string | null
  entered_at: string | null
  submitted_at: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  approved_by: string | null
  approved_at: string | null
  // joined from questionnaire_item when returned by queue views
  line_item?: string
  /** Simplified Chinese wording, when the framework provides it. Display via itemLabel(). */
  line_item_zh?: string | null
  gri_code?: string
  section?: string
}

export interface NexusEvidence {
  id: string
  filename: string
  file_type: string | null
  file_size: number
  file_hash: string
  uploaded_at: string
  uploaded_by_name: string | null
}

export interface NexusAuditEvent {
  id: string
  data_value_id: string
  event_type: 'entered' | 'submitted' | 'reviewed' | 'approved' | 'rejected' | 'published' | 'assigned' | 'overridden'
  actor_user_id: string | null
  actor_name: string | null
  actor_email: string | null
  actor_platform_role: string | null
  actor_workflow_role: string | null
  timestamp: string
  previous_hash: string
  new_hash: string
  comment: string | null
}

/**
 * Dedupe questionnaire-item rows by their canonical disclosure key. The DB
 * holds duplicate rows (the seed has been re-run several times without
 * cleanup) — same gri_code + line_item + scope_split + reporting_scope +
 * unit, different UUIDs. We pick the first row per key and drop the rest so
 * every catalogue view (Calculators, Data entry picker, Workflow, Content
 * index, etc.) shows each disclosure exactly once.
 *
 * Existing assignments that reference one of the dropped IDs still work —
 * the assignment row carries its own questionnaire_item_id, and the entry
 * page looks up by ID, not by listing the tree.
 */
function dedupeQuestionnaireItems(items: NexusQuestionnaireItem[]): NexusQuestionnaireItem[] {
  const seen = new Set<string>()
  const out: NexusQuestionnaireItem[] = []
  for (const it of items) {
    const key = [it.gri_code, it.line_item, it.scope_split ?? '', it.reporting_scope ?? '', it.unit ?? ''].join('|')
    if (seen.has(key)) continue
    seen.add(key)
    out.push(it)
  }
  return out
}

export const nexus = {
  // Questionnaire tree — scoped to a framework. Defaults to GRI 305 (Phase 1).
  tree: async (frameworkId: string = 'gri') => {
    const raw = await request<NexusQuestionnaireItem[]>(
      `/workflow?view=tree&framework_id=${encodeURIComponent(frameworkId)}`,
    )
    return dedupeQuestionnaireItems(raw)
  },

  // Historical 4-year reference for a specific question
  historical: (questionId: string) =>
    request<NexusHistoricalPoint[]>(`/workflow?view=historical&question_id=${encodeURIComponent(questionId)}`),

  /** Evidence files on an assignment (the one record a figure travels through). */
  listEvidence: (assignment_id: string) =>
    request<NexusEvidence[]>(`/workflow?view=evidence&assignment_id=${encodeURIComponent(assignment_id)}`),

  /**
   * Upload a file onto an assignment; the server records it in evidence_ids and
   * bumps the version. With Supabase Storage the browser sends the file straight
   * to a signed upload URL and the server then checks and records it (no API
   * body-size limit); otherwise the bytes go to the API inline.
   */
  uploadEvidence: async (
    assignment_id: string,
    file: File,
    expected_version?: number,
  ): Promise<NexusEvidence & { row_version: number }> => {
    const version = expected_version != null ? { expected_version } : {}
    const plan = await request<
      { mode: 'inline' } | { mode: 'direct'; evidence_id: string; upload_url: string; content_type: string }
    >('/workflow', {
      method: 'POST',
      json: {
        action: 'evidence-upload-url',
        assignment_id,
        filename: file.name,
        file_type: file.type || null,
        file_size: file.size,
        ...version,
      },
    })
    if (plan.mode === 'direct') {
      await uploadToSignedUrl(plan.upload_url, file, plan.content_type)
      return request<NexusEvidence & { row_version: number }>('/workflow', {
        method: 'POST',
        json: {
          action: 'confirm-evidence-upload',
          assignment_id,
          evidence_id: plan.evidence_id,
          filename: file.name,
          ...version,
        },
      })
    }
    const content_base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => {
        const result = reader.result as string
        resolve(result.split(',', 2)[1] ?? '')
      }
      reader.onerror = () => reject(reader.error ?? new DOMException('File could not be read', 'NotReadableError'))
      reader.readAsDataURL(file)
    })
    return request<NexusEvidence & { row_version: number }>('/workflow', {
      method: 'POST',
      json: {
        action: 'upload-evidence',
        assignment_id,
        filename: file.name,
        file_type: file.type || null,
        content_base64,
        ...version,
      },
    })
  },

  removeEvidence: (evidence_id: string) =>
    request<{ ok: true; row_version: number }>('/workflow', {
      method: 'POST',
      json: { action: 'remove-evidence', evidence_id },
    }),

  /** A 60-second link that opens the file (issued after the same access checks as the file itself). */
  evidenceLink: (evidence_id: string) =>
    request<{ url: string; expires_in: number }>(
      `/workflow?view=evidence-link&evidence_id=${encodeURIComponent(evidence_id)}`,
    ),

  /**
   * Open an evidence file in a new tab. The tab is opened synchronously (so
   * popup blockers allow it) and pointed at the short-lived link once issued.
   */
  openEvidence: async (evidence_id: string): Promise<void> => {
    const tab = typeof window !== 'undefined' ? window.open('', '_blank') : null
    try {
      const { url } = await nexus.evidenceLink(evidence_id)
      if (tab) {
        tab.opener = null
        tab.location.href = url
      } else {
        window.location.assign(url)
      }
    } catch (e) {
      tab?.close()
      throw e
    }
  },

  // Blockchain trail
  trail: (data_value_id: string) =>
    request<NexusAuditEvent[]>(`/blockchain?view=trail&data_value_id=${encodeURIComponent(data_value_id)}`),

  hash: (data_value_id: string) =>
    request<{ value_hash: string; status: string }>(
      `/blockchain?view=hash&data_value_id=${encodeURIComponent(data_value_id)}`,
    ),
}

// ── Approved values + assignment history (server/collection/approvedValues.ts) ──
/** An approved figure as reports cite it: immutable approval id + content hash. */
export interface ApprovedValue {
  approvalId: string
  assignmentId: string
  questionId: string
  frameworkId: string
  griCode: string
  lineItem: string
  lineItemZh: string | null
  entityId: string
  periodId: string
  responseType: string
  value: number | null
  valueText: string | null
  unit: string | null
  narrativeBody: string | null
  evidenceIds: string[]
  approvedBy: string | null
  approvedByName: string | null
  approvedAt: string
  contentHash: string
  current: boolean
  supersededAt: string | null
  supersededReason: string | null
}

export interface AssignmentHistory {
  events: Array<{
    id: string
    action: string
    kind: string | null
    from: string | null
    to: string | null
    comment: string | null
    actor_name: string | null
    actor_email: string | null
    at: string
  }>
  reminders: Array<{
    id: string
    kind: string
    recipient: string
    note: string | null
    sender_name: string | null
    at: string
  }>
  approvals: ApprovedValue[]
}

export const collection = {
  approvedValues: (q: {
    periodId: string
    entityId?: string
    questionId?: string
    frameworkId?: string
    griCode?: string
  }) => {
    const p = new URLSearchParams({ view: 'approved-values', period_id: q.periodId })
    if (q.entityId) p.set('entity_id', q.entityId)
    if (q.questionId) p.set('question_id', q.questionId)
    if (q.frameworkId) p.set('framework_id', q.frameworkId)
    if (q.griCode) p.set('gri_code', q.griCode)
    return request<ApprovedValue[]>(`/workflow?${p.toString()}`)
  },
  approval: (id: string) => request<ApprovedValue>(`/workflow?view=approval&id=${encodeURIComponent(id)}`),
  history: (assignmentId: string) =>
    request<AssignmentHistory>(`/workflow?view=assignment-history&id=${encodeURIComponent(assignmentId)}`),
}

// ── Concept mappings (linked-data propagation) ──────────────
export interface ConceptPeer {
  id: string
  concept_key: string
  framework_id: string
  questionnaire_item_id: string
  unit_conversion: number
  gri_code: string | null
  line_item: string | null
  /** Simplified Chinese wording, when the framework provides it. Display via itemLabel(). */
  line_item_zh?: string | null
  unit: string | null
  section: string | null
}

export interface ConceptMappingsResp {
  concept_key: string | null
  mappings: ConceptPeer[]
}

export const conceptMappings = {
  forQuestion: (questionnaire_item_id: string) =>
    request<ConceptMappingsResp>(
      `/concept-mappings?questionnaire_item_id=${encodeURIComponent(questionnaire_item_id)}`,
    ),
  forConcept: (concept_key: string) =>
    request<ConceptMappingsResp>(`/concept-mappings?concept_key=${encodeURIComponent(concept_key)}`),
  override: (data_value_id: string) =>
    request<{ ok: true; id: string; is_overridden: boolean; derived_from: string | null }>('/concept-mappings', {
      method: 'POST',
      json: { action: 'override', data_value_id },
    }),
}
