/**
 * /api/org contracts — request bodies and response DTOs for the organisation
 * tree, membership, collection assignments, reporting periods and comments.
 *
 * The server validates every POST body with these schemas
 * (server/org/actions/*); the SPA infers its types from them
 * (`z.infer<typeof orgEntitySchema>`). Ids use z.guid(): seeded demo ids are
 * not RFC-4122 v4, ownership is enforced server-side (server/collection/ownership.ts).
 */
import { z } from 'zod'

export const guid = z.guid()
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD')
const optText = (max: number) => z.string().max(max).nullable().optional()

// ─── Entities ─────────────────────────────────────────────────────────────

export const orgEntitySchema = z.object({
  id: guid,
  parent_id: guid.nullable(),
  type: z.string(),
  name: z.string(),
  code: z.string().nullable(),
  country: z.string().nullable(),
  equity: z.union([z.number(), z.string()]).nullable(),
  industry: z.string().nullable(),
  included_from: z.string().nullable(),
  created_at: z.union([z.string(), z.date()]),
})
export type OrgEntity = z.infer<typeof orgEntitySchema>

const entityFields = {
  parent_id: guid.nullable().optional(),
  code: z.string().max(100).nullable().optional(),
  country: z.string().max(120).nullable().optional(),
  equity: z.number().min(0).max(100).nullable().optional(),
  industry: z.string().max(200).nullable().optional(),
  included_from: isoDate.nullable().optional(),
}

export const addEntityBody = z.object({
  action: z.literal('add-entity'),
  type: z.string().min(1).max(100),
  name: z.string().min(1).max(300),
  ...entityFields,
})
export const updateEntityBody = z.object({
  action: z.literal('update-entity'),
  id: guid,
  type: z.string().min(1).max(100).optional(),
  name: z.string().min(1).max(300).optional(),
  ...entityFields,
})
export const removeEntityBody = z.object({ action: z.literal('remove-entity'), id: guid })

// ─── Members ──────────────────────────────────────────────────────────────

export const orgMemberSchema = z.object({
  id: guid,
  user_id: guid.nullable(),
  entity_id: guid,
  email: z.string(),
  name: z.string(),
  role: z.string(),
  created_at: z.union([z.string(), z.date()]),
})
export type OrgMember = z.infer<typeof orgMemberSchema>

export const addMemberBody = z.object({
  action: z.literal('add-member'),
  entity_id: guid,
  email: z.email().max(320),
  name: z.string().min(1).max(200),
  role: z.string().min(1).max(80),
  user_id: guid.nullable().optional(),
})
export const removeMemberBody = z.object({ action: z.literal('remove-member'), id: guid })

// ─── Collection assignments ───────────────────────────────────────────────

export const ENTRY_MODES = ['Manual', 'Calculator'] as const
export const ASSIGNMENT_STATUSES = [
  'not_started',
  'in_progress',
  'submitted',
  'reviewed',
  'approved',
  'rejected',
] as const
export const RESPONSE_TYPES = ['numeric', 'narrative', 'table', 'file'] as const

export const addAssignmentBody = z.object({
  action: z.literal('add-assignment'),
  framework_id: z.string().min(1).max(120).default('gri'),
  question_id: guid,
  gri_code: z.string().min(1).max(120),
  line_item: z.string().min(1).max(2000),
  unit: z.string().max(80).nullable().optional(),
  entity_id: guid,
  assignee_email: z.email().max(320),
  assignee_name: z.string().max(200).optional(),
  assignee_user_id: guid.nullable().optional(),
  entry_modes: z.array(z.enum(ENTRY_MODES)).min(1).max(2).optional(),
  due_date: isoDate.nullable().optional(),
  response_type: z.enum(RESPONSE_TYPES).optional(),
  period_id: guid.nullable().optional(),
  reviewer_user_id: guid.nullable().optional(),
  approver_user_id: guid.nullable().optional(),
  owning_department: z.string().trim().max(120).nullable().optional(),
})

export const bulkAddAssignmentsBody = z.object({
  action: z.literal('bulk-add-assignments'),
  framework_id: z.string().min(1).max(120),
  entity_id: guid.optional(),
  filter: z
    .object({
      sections: z.array(z.string().max(300)).max(200).optional(),
      gri_codes: z.array(z.string().max(120)).max(500).optional(),
    })
    .optional(),
  assignee_email: z.email().max(320),
  assignee_name: z.string().min(1).max(200),
  due_date: isoDate.nullable().optional(),
  entry_modes: z.array(z.enum(ENTRY_MODES)).min(1).max(2).optional(),
  reviewer_user_id: guid.nullable().optional(),
  approver_user_id: guid.nullable().optional(),
  reviewer_email: z.email().max(320).optional(),
  approver_email: z.email().max(320).optional(),
  owning_department: z.string().trim().max(120).nullable().optional(),
})

export const assignmentPatchSchema = z
  .object({
    status: z.enum(ASSIGNMENT_STATUSES).optional(),
    value: z.number().nullable().optional(),
    unit: z.string().max(80).nullable().optional(),
    comment: z.string().max(4000).nullable().optional(),
    used_mode: z.enum(ENTRY_MODES).nullable().optional(),
    due_date: isoDate.nullable().optional(),
    narrative_body: z.string().max(200_000).nullable().optional(),
    evidence_ids: z.array(z.string().min(1).max(200)).max(100).optional(),
    entry_modes: z.array(z.enum(ENTRY_MODES)).min(1).max(2).optional(),
    formula: z.string().max(4000).nullable().optional(),
    reviewer_user_id: guid.nullable().optional(),
    approver_user_id: guid.nullable().optional(),
    owning_department: z.string().trim().max(120).nullable().optional(),
  })
  .strict()
export type AssignmentPatch = z.infer<typeof assignmentPatchSchema>

export const updateAssignmentBody = z.object({
  action: z.literal('update-assignment'),
  id: guid,
  patch: assignmentPatchSchema,
  expected_version: z.number().int().positive().optional(),
})
export const removeAssignmentBody = z.object({ action: z.literal('remove-assignment'), id: guid })
export const chaseAssignmentBody = z.object({
  action: z.literal('chase-assignment'),
  id: guid,
  note: z.string().trim().max(500).optional(),
})

// ─── Reporting periods ────────────────────────────────────────────────────

export const PERIOD_STATUSES = ['setup', 'active', 'locked', 'published', 'archived'] as const

export const reportingPeriodSchema = z.object({
  id: guid,
  framework_id: z.string(),
  year: z.number(),
  label: z.string(),
  status: z.enum(PERIOD_STATUSES),
  start_date: z.union([z.string(), z.date()]).nullable(),
  end_date: z.union([z.string(), z.date()]).nullable(),
  submission_deadline: z.union([z.string(), z.date()]).nullable(),
  data_cutoff: z.union([z.string(), z.date()]).nullable(),
  locked_at: z.union([z.string(), z.date()]).nullable(),
  locked_by: z.string().nullable(),
  published_at: z.union([z.string(), z.date()]).nullable(),
  published_by: z.string().nullable(),
  publish_hash: z.string().nullable(),
  notes: z.string().nullable(),
  created_at: z.union([z.string(), z.date()]),
})
export type ReportingPeriod = z.infer<typeof reportingPeriodSchema>

export const createPeriodBody = z.object({
  action: z.literal('create-period'),
  framework_id: z.string().max(120).optional(),
  year: z.coerce.number().int().min(1990).max(2200),
  label: z.string().min(1).max(200),
  start_date: isoDate.nullable().optional().or(z.literal('')),
  end_date: isoDate.nullable().optional().or(z.literal('')),
  submission_deadline: isoDate.nullable().optional().or(z.literal('')),
  /** 数据截止日 — the internal data cut-off; new assignments default their due date to it. */
  data_cutoff: isoDate.nullable().optional(),
  notes: optText(4000),
})
export const transitionPeriodBody = z.object({
  action: z.literal('transition-period'),
  id: guid,
  status: z.enum(PERIOD_STATUSES),
})

// ─── Comments ─────────────────────────────────────────────────────────────

export const assignmentCommentSchema = z.object({
  id: guid,
  assignment_id: guid,
  author_user_id: guid.nullable(),
  author_name: z.string(),
  author_email: z.string(),
  body: z.string(),
  kind: z.string(),
  parent_comment_id: guid.nullable(),
  mentioned_user_ids: z.array(z.string()).nullable(),
  is_request_for_review: z.boolean().nullable(),
  resolved_at: z.union([z.string(), z.date()]).nullable(),
  resolved_by: z.string().nullable(),
  created_at: z.union([z.string(), z.date()]),
})
export type AssignmentComment = z.infer<typeof assignmentCommentSchema>

export const addCommentBody = z.object({
  action: z.literal('add-comment'),
  assignment_id: guid,
  body: z.string().min(1).max(20_000),
  kind: z.string().max(40).optional(),
  parent_comment_id: guid.nullable().optional(),
  mentioned_user_emails: z.array(z.string().max(320)).max(50).optional(),
  is_request_for_review: z.boolean().optional(),
})
export const resolveCommentBody = z.object({ action: z.literal('resolve-comment'), id: guid })
export const reopenCommentBody = z.object({ action: z.literal('reopen-comment'), id: guid })

// ─── Assurance (auditor's public upload) ──────────────────────────────────
//
// The statement travels outside the API body: Vercel refuses request bodies
// over 4.5 MB, so a base64 PDF in JSON cannot carry a real signed statement.
//
//   1. POST /api/org { action: 'assurance-statement-upload-url', upload_token, file_size }
//      → AssuranceUploadTarget.
//   2. mode 'direct': PUT the file's bytes to upload_url with
//      Content-Type: application/pdf (no other headers; the URL carries its own
//      authorisation and expires after expires_in seconds), then
//      POST /api/org { action: 'submit-assurance-statement', upload_token,
//      statement_upload_id: upload_id, signed_by, opinion_type, … }.
//      The server reads the object back, checks it is a PDF within max_bytes,
//      hashes it and signs the request; a refused object is deleted.
//   3. mode 'inline' (no object storage configured — self-hosted and local
//      deployments only): send the file as statement_pdf_b64 instead.
//
// Without a file, submit with neither field.

/** Size cap of a signed assurance statement, enforced on both sides. */
export const ASSURANCE_STATEMENT_MAX_BYTES = 10 * 1024 * 1024
/** Content type the direct upload must be sent with. */
export const ASSURANCE_STATEMENT_CONTENT_TYPE = 'application/pdf'

const uploadToken = z.string().min(16).max(200)

export const assuranceStatementUploadUrlBody = z.object({
  action: z.literal('assurance-statement-upload-url'),
  upload_token: uploadToken,
  /** The file's size in bytes, checked before a URL is issued. */
  file_size: z.number().int().min(0),
})
export type AssuranceStatementUploadUrl = z.infer<typeof assuranceStatementUploadUrlBody>

export const assuranceUploadTargetSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('direct'),
    /** Pass back as statement_upload_id on submit. */
    upload_id: guid,
    upload_url: z.string(),
    content_type: z.literal(ASSURANCE_STATEMENT_CONTENT_TYPE),
    expires_in: z.number(),
    max_bytes: z.number(),
  }),
  z.object({ mode: z.literal('inline'), max_bytes: z.number() }),
])
export type AssuranceUploadTarget = z.infer<typeof assuranceUploadTargetSchema>

export const submitAssuranceStatementBody = z
  .object({
    action: z.literal('submit-assurance-statement'),
    upload_token: uploadToken,
    signed_by: z.string().trim().min(1).max(200),
    opinion_type: z.enum(['limited', 'reasonable']),
    auditor_firm: z.string().trim().max(200).nullable().optional(),
    isae_reference: z.string().trim().max(200).nullable().optional(),
    notes: z.string().max(4000).nullable().optional(),
    /** upload_id of a direct upload (mode 'direct'). */
    statement_upload_id: guid.nullable().optional(),
    /** Base64 PDF for mode 'inline' only; ≤ 10 MB decoded (base64 is 4/3 of the bytes). */
    statement_pdf_b64: z
      .string()
      .max(Math.ceil(ASSURANCE_STATEMENT_MAX_BYTES / 3) * 4 + 4)
      .regex(/^[A-Za-z0-9+/=\s]*$/, 'base64')
      .nullable()
      .optional(),
  })
  .refine((b) => !(b.statement_upload_id && b.statement_pdf_b64), {
    message: 'Send either statement_upload_id or statement_pdf_b64, not both',
    path: ['statement_upload_id'],
  })
export type SubmitAssuranceStatement = z.infer<typeof submitAssuranceStatementBody>

// ─── Saved views ──────────────────────────────────────────────────────────

export const saveViewBody = z.object({
  action: z.literal('save-view'),
  page: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(200),
  /** Page-specific filter state, stored as JSON. */
  filters: z.union([z.record(z.string(), z.unknown()), z.array(z.unknown())]),
  is_shared: z.boolean().optional(),
  is_default: z.boolean().optional(),
})
export const deleteSavedViewBody = z.object({ action: z.literal('delete-saved-view'), id: guid })

// ─── Framework enablement / preference ────────────────────────────────────

const frameworkId = z.string().trim().min(1).max(120)
export const enableFrameworkBody = z.object({ action: z.literal('enable-framework'), framework_id: frameworkId })
export const disableFrameworkBody = z.object({ action: z.literal('disable-framework'), framework_id: frameworkId })
export const setPreferredFrameworkBody = z.object({
  action: z.literal('set-preferred-framework'),
  framework_id: frameworkId,
})

// ─── Targets ──────────────────────────────────────────────────────────────

export const upsertTargetBody = z.object({
  action: z.literal('upsert-target'),
  id: guid.optional(),
  framework_id: z.string().max(120).optional(),
  kind: z.string().min(1).max(60),
  label: z.string().min(1).max(300),
  scope_coverage: optText(500),
  baseline_year: z.number().int().min(1900).max(2200),
  baseline_value: z.number(),
  baseline_unit: optText(40),
  target_year: z.number().int().min(1900).max(2200),
  target_reduction_pct: z.number(),
  status: optText(40),
  validated_by: optText(200),
  notes: optText(4000),
})
export const removeTargetBody = z.object({ action: z.literal('remove-target'), id: guid })

// ─── Material topics / materiality ────────────────────────────────────────

export const upsertMaterialTopicBody = z.object({
  action: z.literal('upsert-material-topic'),
  id: guid.optional(),
  framework_id: z.string().max(120).optional(),
  topic_name: z.string().min(1).max(300),
  topic_category: optText(200),
  linked_gri_codes: z.array(z.string().max(120)).max(200).nullable().optional(),
  impact_score: z.number().nullable().optional(),
  financial_score: z.number().nullable().optional(),
  dma_status: optText(40),
  rationale: optText(4000),
  owner_email: optText(320),
})
export const removeMaterialTopicBody = z.object({ action: z.literal('remove-material-topic'), id: guid })

export const upsertMaterialityAssessmentBody = z.object({
  action: z.literal('upsert-materiality-assessment'),
  id: guid.optional(),
  framework_id: z.string().max(120).optional(),
  label: z.string().min(1).max(300),
  kind: optText(40),
  status: optText(40),
  methodology: optText(4000),
  conducted_by: optText(300),
  conducted_on: isoDate.nullable().optional().or(z.literal('')),
  stakeholders_engaged: z.array(z.unknown()).max(500).nullable().optional(),
})
export const finalizeMaterialityBody = z.object({ action: z.literal('finalize-materiality') })

// ─── Notifications ────────────────────────────────────────────────────────

export const markNotificationReadBody = z.object({
  action: z.literal('mark-notification-read'),
  id: z.union([z.literal('all'), guid]),
})

// ─── Anomalies ────────────────────────────────────────────────────────────

export const ANOMALY_STATUSES = ['open', 'investigating', 'resolved', 'dismissed'] as const
export type AnomalyStatus = (typeof ANOMALY_STATUSES)[number]
/**
 * Triage key of an anomaly: `<assignment_id>|<anomaly_type>` — the same string
 * as the anomaly's `id` in the anomaly-scan view.
 */
export const ANOMALY_KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\|[a-z_]{1,100}$/i
/**
 * Triage state the anomaly-scan view returns on every anomaly (set with
 * update-anomaly-status; 'open' with null note/time when never triaged).
 */
export interface AnomalyTriage {
  triage_status: AnomalyStatus
  triage_note: string | null
  triage_changed_at: string | null
}
export const updateAnomalyStatusBody = z.object({
  action: z.literal('update-anomaly-status'),
  anomaly_key: z.string().min(1).max(400),
  status: z.enum(ANOMALY_STATUSES),
  note: optText(2000),
})
const anomalyType = z.string().min(1).max(100)
export const suppressAnomalyBody = z.object({
  action: z.literal('suppress-anomaly'),
  assignment_id: guid,
  anomaly_type: anomalyType,
  /** At least 10 characters once trimmed (checked by the action: error reason_too_short). */
  reason: z.string().min(1).max(2000),
})
export const restoreAnomalyBody = z.object({
  action: z.literal('restore-anomaly'),
  assignment_id: guid,
  anomaly_type: anomalyType,
})

// ─── Assurance (signed-in side) ───────────────────────────────────────────

export const OPINION_TYPES = ['limited', 'reasonable'] as const
export const requestAssuranceBody = z.object({
  action: z.literal('request-assurance'),
  period_id: guid,
  auditor_email: z.string().trim().pipe(z.email().max(320)),
  auditor_name: optText(200),
  auditor_firm: optText(200),
  opinion_type: z.enum(OPINION_TYPES).nullable().optional(),
  isae_reference: optText(200),
  notes: optText(4000),
})
export const withdrawAssuranceBody = z.object({ action: z.literal('withdraw-assurance'), id: guid })
export const rotateUploadTokenBody = z.object({ action: z.literal('rotate-upload-token'), id: guid })
