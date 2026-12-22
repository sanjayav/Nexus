/**
 * /api/reports contracts — the report lifecycle actions (POST bodies), the
 * view queries, and the DTOs of the main payloads.
 *
 * The server validates with these schemas (server/reports/*); the SPA infers
 * its types from them (`z.infer<typeof reportActionSchema>`). The public
 * `verify` and `public` payloads are what QR codes in frozen reports open:
 * their shape is fixed.
 */
import { z } from 'zod'

export const guid = z.guid()
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD')
const sha256 = z.string().regex(/^[0-9a-f]{64}$/)

// ─── Section body ────────────────────────────────────────────────────────

export const reportRunSchema = z.union([
  z.object({ t: z.literal('text'), text: z.string().max(20_000) }),
  z.object({ t: z.literal('cite'), id: guid }),
])
export const reportBlockSchema = z.object({
  id: z.string().min(1).max(64),
  type: z.enum(['p', 'h']),
  runs: z.array(reportRunSchema).max(400),
})
export type ReportBlockInput = z.infer<typeof reportBlockSchema>

/** Serialised section body limit (characters of JSON). */
export const SECTION_BODY_MAX_CHARS = 400_000

// ─── Actions (POST /api/reports { action, … }) ───────────────────────────

export const reportActionBodies = {
  create: z.object({
    action: z.literal('create'),
    period_id: guid,
    owner_id: guid.optional(),
    signatory_ids: z.array(guid).max(12).optional(),
    section_keys: z.array(z.string().max(40)).max(40).optional(),
    annual_report_date: isoDate.nullable().optional(),
    language: z.enum(['zh', 'en']).optional(),
  }),
  'update-settings': z.object({
    action: z.literal('update-settings'),
    id: guid,
    owner_id: guid.optional(),
    signatory_ids: z.array(guid).max(12).optional(),
    annual_report_date: isoDate.nullable().optional(),
  }),
  'assign-section': z.object({
    action: z.literal('assign-section'),
    section_id: guid,
    owner_id: guid.nullable(),
    reviewer_id: guid.nullable(),
    due_date: isoDate.nullable(),
  }),
  'acquire-lock': z.object({ action: z.literal('acquire-lock'), section_id: guid }),
  'release-lock': z.object({ action: z.literal('release-lock'), section_id: guid }),
  'save-section': z.object({
    action: z.literal('save-section'),
    section_id: guid,
    base_revision: z.number().int().min(0),
    blocks: z.array(reportBlockSchema).max(400),
    new_citations: z
      .array(z.object({ id: guid, assignment_id: guid }))
      .max(200)
      .default([]),
  }),
  'accept-value': z.object({ action: z.literal('accept-value'), citation_id: guid }),
  'submit-section': z.object({ action: z.literal('submit-section'), section_id: guid }),
  'return-section': z.object({ action: z.literal('return-section'), section_id: guid, note: z.string().max(4000) }),
  'finalise-section': z.object({ action: z.literal('finalise-section'), section_id: guid }),
  'reopen-section': z.object({ action: z.literal('reopen-section'), section_id: guid, reason: z.string().max(4000) }),
  'start-read-through': z.object({ action: z.literal('start-read-through'), id: guid }),
  'return-to-drafting': z.object({ action: z.literal('return-to-drafting'), id: guid, note: z.string().max(4000) }),
  'mark-read': z.object({ action: z.literal('mark-read'), id: guid, reading_hash: sha256 }),
  freeze: z.object({ action: z.literal('freeze'), id: guid }),
  withdraw: z.object({ action: z.literal('withdraw'), id: guid, reason: z.string().max(4000) }),
  sign: z.object({
    action: z.literal('sign'),
    id: guid,
    version_id: guid,
    content_hash: sha256,
    comment: z.string().max(2000).nullable().optional(),
  }),
  'record-resolution': z.object({
    action: z.literal('record-resolution'),
    id: guid,
    version_id: guid,
    meeting_date: z.string().max(10),
    resolution_no: z.string().max(120),
    session: z.string().max(120).nullable().optional(),
  }),
  lock: z.object({ action: z.literal('lock'), id: guid }),
  /** Public links in the artefact come from APP_BASE_URL on the server; the client sends no origin. */
  publish: z.object({ action: z.literal('publish'), id: guid }),
  'create-share-link': z.object({
    action: z.literal('create-share-link'),
    artifact_id: guid,
    expires_in_days: z.number().int().min(0).max(3650).optional(),
    password: z.string().min(4).max(200).optional(),
  }),
  'revoke-share-link': z.object({ action: z.literal('revoke-share-link'), id: guid }),
} as const

export type ReportActionName = keyof typeof reportActionBodies

export const reportActionSchema = z.discriminatedUnion('action', [
  reportActionBodies.create,
  reportActionBodies['update-settings'],
  reportActionBodies['assign-section'],
  reportActionBodies['acquire-lock'],
  reportActionBodies['release-lock'],
  reportActionBodies['save-section'],
  reportActionBodies['accept-value'],
  reportActionBodies['submit-section'],
  reportActionBodies['return-section'],
  reportActionBodies['finalise-section'],
  reportActionBodies['reopen-section'],
  reportActionBodies['start-read-through'],
  reportActionBodies['return-to-drafting'],
  reportActionBodies['mark-read'],
  reportActionBodies.freeze,
  reportActionBodies.withdraw,
  reportActionBodies.sign,
  reportActionBodies['record-resolution'],
  reportActionBodies.lock,
  reportActionBodies.publish,
  reportActionBodies['create-share-link'],
  reportActionBodies['revoke-share-link'],
])
export type ReportAction = z.infer<typeof reportActionSchema>

// ─── Views (GET /api/reports?view=…) ─────────────────────────────────────
// Query strings arrive as strings or string arrays; the first value counts.

const first = (v: unknown): unknown => (Array.isArray(v) ? (v as unknown[])[0] : v)
const qId = z.preprocess(first, guid)
const qText = (max: number) => z.preprocess(first, z.string().max(max))
const qToken = z.preprocess(first, z.string().min(1).max(200))
/** Each view schema pins its own name, so a query cannot be replayed into another view. */
const view = <N extends string>(name: N) => z.preprocess(first, z.literal(name))

export const reportViewQueries = {
  list: z.object({ view: view('list') }),
  people: z.object({ view: view('people') }),
  detail: z.object({ view: view('detail'), id: qId }),
  sources: z.object({ view: view('sources'), id: qId, section_key: qText(60).optional() }),
  preview: z.object({ view: view('preview'), id: qId }),
  version: z.object({ view: view('version'), id: qId, version_id: qId }),
  'version-pdf': z.object({ view: view('version-pdf'), id: qId, version_id: qId }),
  artifacts: z.object({ view: view('artifacts') }),
  'artifact-pdf': z.object({ view: view('artifact-pdf'), id: qId }),
  'artifact-docx': z.object({ view: view('artifact-docx'), id: qId }),
  impact: z.object({ view: view('impact'), assignment_id: qId }),
  history: z.object({ view: view('history'), id: qId }),
} as const

/** Public, token-gated views (no session): what QR codes and share links open. */
export const publicReportViewQueries = {
  verify: z.object({ view: view('verify'), token: qToken }),
  public: z.object({ view: view('public'), token: qToken }),
} as const

export const PUBLIC_REPORT_VIEWS = ['verify', 'public'] as const
export type PublicReportView = (typeof PUBLIC_REPORT_VIEWS)[number]

// ─── DTOs ────────────────────────────────────────────────────────────────

export const publishResultSchema = z.object({
  artifactId: guid,
  label: z.string(),
  verificationToken: z.string(),
  verifyUrl: z.string(),
  pdfSha256: z.string(),
  contentHash: z.string(),
  anchored: z.boolean(),
})
export type PublishResult = z.infer<typeof publishResultSchema>

export const shareLinkSchema = z.object({
  id: guid,
  token: z.string(),
  expires_at: z.union([z.string(), z.date()]).nullable(),
  created_at: z.union([z.string(), z.date()]),
  url: z.string(),
})
export type ShareLink = z.infer<typeof shareLinkSchema>

export const verifyCheckSchema = z.object({ key: z.enum(['pdf', 'content', 'signatures', 'board']), ok: z.boolean() })

/** GET ?view=verify — what the /verify/:token page (and every QR code) reads. */
export const verifyResultSchema = z.object({
  verified: z.boolean(),
  checks: z.array(verifyCheckSchema),
  organisation: z.string(),
  market: z.enum(['cn', 'global']),
  framework: z.string(),
  year: z.number().nullable(),
  locale: z.string().nullable(),
  published: z.object({ at: z.union([z.string(), z.date()]), by: z.string().nullable(), version: z.number() }),
  pdf: z.object({ sha256: z.string(), size: z.number() }),
  anchor: z
    .object({
      tipHash: z.string(),
      calendar: z.string().nullable(),
      anchoredAt: z.union([z.string(), z.date()]).nullable(),
    })
    .nullable(),
  report: z
    .object({
      title: z.string(),
      label: z.string(),
      candidateLabel: z.string(),
      state: z.string(),
      contentHash: z.string(),
      recomputedHash: z.string(),
      frozenAt: z.string(),
      board: z
        .object({ meetingDate: z.string(), resolutionNo: z.string().nullable(), session: z.string().nullable() })
        .nullable(),
      signatures: z.array(z.object({ name: z.string().nullable(), signedAt: z.string(), contentHash: z.string() })),
    })
    .nullable(),
  content: z.unknown(),
})
export type VerifyResult = z.infer<typeof verifyResultSchema>

/** GET ?view=public — a published report behind a share link. */
export const publicReportSchema = z.object({
  ok: z.literal(true),
  passwordProtected: z.boolean(),
  market: z.enum(['cn', 'global']),
  report: z.object({
    organisation: z.string(),
    title: z.string().nullable(),
    period: z.unknown(),
    locale: z.string().nullable(),
    publishedAt: z.union([z.string(), z.date()]),
    publishedBy: z.string().nullable(),
    verificationToken: z.string(),
    pdfSha256: z.string(),
    contentHash: z.string().nullable(),
    snapshotAvailable: z.boolean(),
    sections: z.unknown(),
    metrics: z.unknown(),
    narratives: z.unknown(),
    signoff: z.unknown(),
  }),
})
export type PublicReport = z.infer<typeof publicReportSchema>
