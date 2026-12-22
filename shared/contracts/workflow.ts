/**
 * /api/workflow contracts — evidence uploads, the read views and their DTOs.
 *
 * The server validates with these schemas (server/workflow/registry.ts); the
 * SPA infers its request types from them. Query strings arrive as strings or
 * string arrays; the first value counts.
 */
import { z } from 'zod'

const guid = z.guid()
const first = (v: unknown): unknown => (Array.isArray(v) ? (v as unknown[])[0] : v)
const qId = z.preprocess(first, guid)
const qText = (max: number) => z.preprocess(first, z.string().max(max))
const filename = z.string().trim().min(1).max(255)
/** Each view schema pins its own name, so a query cannot be replayed into another view. */
const view = <N extends string>(name: N) => z.preprocess(first, z.literal(name))
const expectedVersion = z.number().int().positive().optional()

// ─── Actions (POST /api/workflow { action, … }) ──────────────────────────

export const workflowActionBodies = {
  /** The bytes in the request body (small files and API clients; Vercel caps bodies at 4.5 MB). */
  'upload-evidence': z.object({
    action: z.literal('upload-evidence'),
    assignment_id: guid,
    filename,
    file_type: z.string().max(200).nullable().optional(),
    content_base64: z.string().min(1),
    expected_version: expectedVersion,
  }),
  /** A signed URL the browser uploads one file to (Supabase Storage), or `{ mode: 'inline' }` without it. */
  'evidence-upload-url': z.object({
    action: z.literal('evidence-upload-url'),
    assignment_id: guid,
    filename,
    file_type: z.string().max(200).nullable().optional(),
    file_size: z.number().int().nonnegative(),
    expected_version: expectedVersion,
  }),
  /** Read the uploaded object back, check it, hash it, record it. */
  'confirm-evidence-upload': z.object({
    action: z.literal('confirm-evidence-upload'),
    assignment_id: guid,
    evidence_id: guid,
    filename,
    expected_version: expectedVersion,
  }),
  'remove-evidence': z.object({ action: z.literal('remove-evidence'), evidence_id: guid }),
  /** Legacy pre-Nexus task list (a POST without `action`). */
  'create-task': z.object({
    action: z.literal('create-task'),
    title: z.string().trim().min(1).max(500),
    type: z.string().max(40).nullish(),
    description: z.string().max(10_000).nullish(),
    facility_id: guid.nullish(),
    data_type: z.string().max(100).nullish(),
    period: z.string().max(40).nullish(),
    priority: z.enum(['critical', 'high', 'medium', 'low']).nullish(),
    assigned_to: guid.nullish(),
    due_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}/)
      .nullish(),
  }),
} as const

export type UploadEvidenceBody = z.infer<(typeof workflowActionBodies)['upload-evidence']>
export type EvidenceUploadUrlBody = z.infer<(typeof workflowActionBodies)['evidence-upload-url']>
export type ConfirmEvidenceUploadBody = z.infer<(typeof workflowActionBodies)['confirm-evidence-upload']>

/** Actions of the retired data_value pipeline (M8): 410 workflow_retired. */
export const RETIRED_WORKFLOW_ACTIONS = ['enter-value', 'submit', 'review', 'approve', 'publish'] as const
/** Views of the retired data_value pipeline (M8): 410 workflow_retired. */
export const RETIRED_WORKFLOW_VIEWS = ['review-queue', 'approval-queue'] as const

// ─── Views (GET /api/workflow?view=…) ────────────────────────────────────

export const workflowViewQueries = {
  tree: z.object({ view: view('tree'), framework_id: qText(40).optional() }),
  historical: z.object({ view: view('historical'), question_id: qId }),
  evidence: z.object({ view: view('evidence'), assignment_id: qId }),
  'evidence-link': z.object({ view: view('evidence-link'), evidence_id: qId }),
  'evidence-file': z.object({ view: view('evidence-file'), evidence_id: qId }),
  'approved-values': z.object({
    view: view('approved-values'),
    period_id: qId,
    entity_id: qId.optional(),
    question_id: qId.optional(),
    framework_id: qText(40).optional(),
    gri_code: qText(60).optional(),
  }),
  approval: z.object({ view: view('approval'), id: qId }),
  'assignment-history': z.object({ view: view('assignment-history'), id: qId }),
  /** Legacy pre-Nexus task list (a GET without `view`). */
  tasks: z.object({
    view: view('tasks'),
    status: qText(40).optional(),
    assigned_to: qId.optional(),
    type: qText(40).optional(),
    priority: qText(20).optional(),
  }),
} as const

/** The one public view: a file opened with the 60-second ticket from `evidence-link` (a new tab sends no bearer). */
export const publicWorkflowViewQueries = {
  'evidence-file': z.object({
    view: view('evidence-file'),
    evidence_id: qId,
    ticket: z.preprocess(first, z.string().min(1).max(4096)),
  }),
} as const

// ─── DTOs ────────────────────────────────────────────────────────────────

export const evidenceRecordSchema = z.object({
  id: z.string(),
  filename: z.string(),
  file_type: z.string().nullable(),
  file_size: z.number(),
  file_hash: z.string(),
  uploaded_at: z.union([z.string(), z.date()]),
  row_version: z.number(),
})
export type EvidenceRecord = z.infer<typeof evidenceRecordSchema>

export const evidenceUploadTargetSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('direct'),
    evidence_id: z.string(),
    upload_url: z.string(),
    content_type: z.string(),
    expires_in: z.number(),
    max_bytes: z.number(),
  }),
  z.object({ mode: z.literal('inline'), max_bytes: z.number() }),
])
export type EvidenceUploadTarget = z.infer<typeof evidenceUploadTargetSchema>

export const evidenceLinkSchema = z.object({ url: z.string(), expires_in: z.number() })
export type EvidenceLink = z.infer<typeof evidenceLinkSchema>
