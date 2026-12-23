/**
 * /api/ai contracts — request bodies, response DTOs and the assistant's
 * streaming protocol. The server validates with these schemas (api/ai/*,
 * server/ai/*); the SPA infers its types from them.
 *
 * Principles every endpoint keeps:
 *   - figures come only from stored data; each one carries a citation;
 *   - every response body carries the statutory label fields (`aiLabelSchema`);
 *   - the browser never talks to a model provider;
 *   - a refusal is one of AI_ERROR_CODES with the usual error body
 *     `{ error, code, requestId, details? }`.
 *
 * ── Endpoints ──────────────────────────────────────────────────────────────
 *   POST /api/ai/assistant        aiAssistantRequestSchema → SSE (below) or aiAssistantResponseSchema
 *   POST /api/ai/draft            aiDraftRequestSchema     → aiDraftResponseSchema
 *   POST /api/ai/insert-draft     aiInsertDraftRequestSchema → aiInsertDraftResponseSchema
 *   GET  /api/ai/insert-draft?section_id=…                 → aiSectionProvenanceSchema
 *   POST /api/ai/explain-value    aiExplainValueRequestSchema → aiExplainValueResponseSchema
 *   POST /api/ai/review-summary   aiReviewSummaryRequestSchema → aiReviewSummaryResponseSchema
 *   GET  /api/ai/assistant                                 → aiAvailabilitySchema (no model call)
 *   POST /api/ai/analyze-gaps     aiGapAnalysisRequestSchema (response unchanged; see api/ai/analyze-gaps.ts)
 *
 * ── Assistant stream (protocol version 1) ──────────────────────────────────
 * `POST /api/ai/assistant` answers `text/event-stream` unless the request
 * says `Accept: application/json` or `"stream": false`, in which case the
 * same run is returned as one JSON body (aiAssistantResponseSchema). Use the
 * JSON form where a proxy buffers or strips event streams.
 *
 * Refusals decided before the first byte (401, 402 trial_expired, 403
 * ai_disabled / demo_read_only, 429 rate_limited / ai_budget_exceeded, 503
 * ai_not_configured) are ordinary JSON error responses with their HTTP
 * status, in both forms. Once the stream is open the status is 200 and a
 * failure arrives as an `error` event.
 *
 * Wire format: `event: <type>\ndata: <one-line JSON>\n\n`. A comment line
 * `: ping` is sent every 15 seconds while the model is silent. Events, in
 * the order they can occur:
 *
 *   start      { v: 1, requestId, ai_generated, ai_label, ai_provider, ai_model, locale }
 *              Always first. The label must be shown with the answer.
 *   tool       { id, name, status: 'running' | 'done' | 'error' | 'denied', title, summary? }
 *              One step of the read-only tool loop. `running` then exactly one
 *              of the other three with the same `id`. `title` is localised
 *              ("Reading approved values"); `summary` says what came back
 *              ("12 values"). `denied` = the caller lacks the permission of
 *              the endpoint the tool mirrors.
 *   citations  { citations: AiCitation[] }
 *              Sources that became citable after a tool finished (additive;
 *              keys are stable for the run). The text refers to them as
 *              `[c1]`, `[c2]`, …
 *   text       { delta }
 *              Answer text, in order. Concatenate the deltas.
 *   reset      {}
 *              Discard the text received so far: the model produced interim
 *              text and then went on to call a tool. Rare.
 *   actions    { actions: AiAction[] }
 *              Proposed next steps. Deep links only; nothing is executed.
 *   usage      { tokensIn, tokensOut, cached }
 *   error      { code, message, retryable }
 *              The run failed after the stream opened. Followed by `done`.
 *   done       AiAssistantResult
 *              Always last: the complete answer (text, the citations the text
 *              refers to, actions, follow-ups, numeral check, stop reason).
 *              A client that only reads `done` has everything.
 *
 * Aborting the request (closing the connection) stops the run.
 */
import { z } from 'zod'

const guid = z.guid()

// ─── Errors ────────────────────────────────────────────────────────────────

/** Codes an AI endpoint can refuse with (HTTP status in brackets). */
export const AI_ERROR_CODES = [
  /** [403] AI is switched off for the organisation or the deployment. */
  'ai_disabled',
  /** [503] The organisation's provider has no credentials on this deployment. */
  'ai_not_configured',
  /** [403] The shared public demo (unless the read-only assistant is enabled there). */
  'demo_read_only',
  /** [402] The organisation's trial has ended. */
  'trial_expired',
  /** [429] Per-user or per-organisation request limit; `Retry-After` is set. */
  'rate_limited',
  /** [429] The organisation's daily AI token budget is used up; resets at 00:00 UTC. */
  'ai_budget_exceeded',
  /** [502] The provider call failed. */
  'ai_provider_failed',
  /** [422] The model declined to answer. */
  'ai_refused',
  /** [415] The file type cannot be read by the organisation's provider. */
  'ai_unsupported_input',
] as const
export type AiErrorCode = (typeof AI_ERROR_CODES)[number]

// ─── Label ─────────────────────────────────────────────────────────────────

/**
 * Spread into every AI response body. `ai_label` is the localised statutory
 * notice (zh: 人工智能生成 wording) and must stay visible wherever the
 * content is shown or stored.
 */
export const aiLabelSchema = z.object({
  ai_generated: z.literal(true),
  ai_label: z.string(),
  ai_provider: z.enum(['anthropic', 'openai_compatible']).nullable(),
  ai_model: z.string().nullable(),
  locale: z.enum(['en', 'zh', 'th']),
})
export type AiLabelFields = z.infer<typeof aiLabelSchema>

export const aiUsageSchema = z.object({
  tokensIn: z.number(),
  tokensOut: z.number(),
  cached: z.number(),
})
export type AiUsage = z.infer<typeof aiUsageSchema>

// ─── Citations ─────────────────────────────────────────────────────────────

export const AI_CITATION_KINDS = [
  /** An approved value (id = approval id; immutable, hash-pinned). */
  'value',
  /** A disclosure assignment (id = assignment id), whatever its status. */
  'assignment',
  /** A framework requirement (id = questionnaire item id). */
  'disclosure',
  /** An evidence file's metadata (id = evidence id). */
  'evidence',
  /** A stored or rule-detected anomaly. */
  'anomaly',
  /** A library emission factor (id = factor id). */
  'emission_factor',
  /** An audit-log entry. */
  'audit',
  /** A report. */
  'report',
  /** A dashboard aggregate (id = the metric key). */
  'metric',
  /** A prior-year value of the same disclosure. */
  'history',
] as const
export type AiCitationKind = (typeof AI_CITATION_KINDS)[number]

export const aiCitationSchema = z.object({
  /** Marker used in the text: `[c3]` in assistant answers, `v3` in draft segments. */
  key: z.string(),
  kind: z.enum(AI_CITATION_KINDS),
  /** Id of the cited record (see AI_CITATION_KINDS). */
  id: z.string(),
  /** Human label in the answer's language, e.g. "GRI 305-1 Scope 1 (Shanghai plant)". */
  label: z.string(),
  /** In-app deep link that opens the cited record, or null when there is no page for it. */
  href: z.string().nullable(),
  /** Exact stored figure as decimal text, when the source is numeric. */
  value: z.string().nullable().optional(),
  unit: z.string().nullable().optional(),
  /** Reporting year the figure belongs to. */
  year: z.number().nullable().optional(),
  entity: z.string().nullable().optional(),
  code: z.string().nullable().optional(),
  /** For kind 'value': what a report citation pins (POST /api/reports save-section new_citations). */
  assignmentId: z.string().nullable().optional(),
  contentHash: z.string().nullable().optional(),
})
export type AiCitation = z.infer<typeof aiCitationSchema>

/** A numeral in generated text that matches no cited or supplied figure. */
export const aiUnverifiedNumeralSchema = z.object({
  /** The numeral as written, e.g. "12.5%". */
  text: z.string(),
  /** Offset into `text` (UTF-16 code units). */
  start: z.number().int(),
  end: z.number().int(),
})
export type AiUnverifiedNumeral = z.infer<typeof aiUnverifiedNumeralSchema>

export const aiNumeralCheckSchema = z.object({
  /** True when every numeral in the text is cited, supplied by the user, or an identifier. */
  verified: z.boolean(),
  unverified: z.array(aiUnverifiedNumeralSchema),
})
export type AiNumeralCheck = z.infer<typeof aiNumeralCheckSchema>

// ─── Assistant ─────────────────────────────────────────────────────────────

export const AI_ASSISTANT_MAX_MESSAGES = 24
export const AI_ASSISTANT_MAX_MESSAGE_CHARS = 4000

export const aiAssistantMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(AI_ASSISTANT_MAX_MESSAGE_CHARS),
})
export type AiAssistantMessage = z.infer<typeof aiAssistantMessageSchema>

/** What the user is looking at. Hints only: the server re-checks every id against the caller's scope. */
export const aiPageContextSchema = z.object({
  /** Current pathname, e.g. "/workflow/review". */
  route: z.string().max(200).optional(),
  /** How wide the assistant should look: this page, the open report, or everything the caller may read. */
  scope: z.enum(['page', 'report', 'all']).optional(),
  periodId: guid.optional(),
  reportingYear: z.number().int().min(2000).max(2100).optional(),
  frameworkId: z.string().max(40).optional(),
  reportId: guid.optional(),
  /** The item selected on the page, if any. */
  selected: z
    .object({
      kind: z.enum(['assignment', 'disclosure', 'report', 'report_section', 'anomaly', 'evidence']),
      id: z.string().max(80),
      /** Its on-screen title, shown back in tool steps. Not trusted for access. */
      label: z.string().max(300).optional(),
    })
    .optional(),
})
export type AiPageContext = z.infer<typeof aiPageContextSchema>

export const aiAssistantRequestSchema = z.object({
  /** The conversation so far; the last message must be the user's. */
  messages: z.array(aiAssistantMessageSchema).min(1).max(AI_ASSISTANT_MAX_MESSAGES),
  context: aiPageContextSchema.optional(),
  /** false = one JSON body instead of an event stream (same as `Accept: application/json`). */
  stream: z.boolean().optional(),
})
export type AiAssistantRequest = z.infer<typeof aiAssistantRequestSchema>

export const AI_TOOL_NAMES = [
  'get_overview',
  'list_my_work',
  'list_assignments',
  'get_assignment',
  'list_approved_values',
  'list_disclosures',
  'list_anomalies',
  'list_evidence',
  'search_emission_factors',
  'list_audit_entries',
  'list_reports',
] as const
export type AiToolName = (typeof AI_TOOL_NAMES)[number]

export const aiToolStepSchema = z.object({
  id: z.string(),
  name: z.enum(AI_TOOL_NAMES),
  status: z.enum(['running', 'done', 'error', 'denied']),
  /** Localised, e.g. "Reading approved values" / "读取已通过数据". */
  title: z.string(),
  /** Localised result line, e.g. "12 values". Absent while running. */
  summary: z.string().optional(),
})
export type AiToolStep = z.infer<typeof aiToolStepSchema>

/** A suggested next step: a deep link the user may follow. Never executed by the server. */
export const aiActionSchema = z.object({
  id: z.string(),
  label: z.string(),
  /** In-app path (starts with "/"). */
  href: z.string(),
  kind: z.enum(['open', 'review', 'enter_data', 'write', 'fix']),
})
export type AiAction = z.infer<typeof aiActionSchema>

export const AI_STOP_REASONS = [
  /** The model finished its answer. */
  'complete',
  /** The stored data cannot answer the question; `text` says so. */
  'insufficient_data',
  /** The tool loop hit its step limit; `text` is the best partial answer. */
  'max_steps',
  /** The answer was cut at the output limit. */
  'truncated',
  /** The model declined. */
  'refused',
  /** The run failed; see the `error` event / `error` field. */
  'error',
] as const
export type AiStopReason = (typeof AI_STOP_REASONS)[number]

export const aiAssistantResultSchema = z.object({
  text: z.string(),
  /** Only the sources the text refers to, in order of first reference. */
  citations: z.array(aiCitationSchema),
  actions: z.array(aiActionSchema),
  /** Up to three suggested follow-up questions, in the answer's language. */
  followUps: z.array(z.string()),
  steps: z.array(aiToolStepSchema),
  stopReason: z.enum(AI_STOP_REASONS),
  /** Numerals in `text` that match nothing a tool returned or the user wrote. */
  numerals: aiNumeralCheckSchema,
  usage: aiUsageSchema,
  error: z.object({ code: z.string(), message: z.string(), retryable: z.boolean() }).optional(),
})
export type AiAssistantResult = z.infer<typeof aiAssistantResultSchema>

/** The JSON (non-streaming) response of POST /api/ai/assistant. */
export const aiAssistantResponseSchema = aiAssistantResultSchema.extend(aiLabelSchema.shape)
export type AiAssistantResponse = z.infer<typeof aiAssistantResponseSchema>

/** Stream events, keyed by SSE `event:` name; the value is the JSON in `data:`. */
export const aiStreamEventSchemas = {
  start: aiLabelSchema.extend({ v: z.literal(1), requestId: z.string() }),
  tool: aiToolStepSchema,
  citations: z.object({ citations: z.array(aiCitationSchema) }),
  text: z.object({ delta: z.string() }),
  reset: z.object({}),
  actions: z.object({ actions: z.array(aiActionSchema) }),
  usage: aiUsageSchema,
  error: z.object({ code: z.string(), message: z.string(), retryable: z.boolean() }),
  done: aiAssistantResultSchema,
} as const
export type AiStreamEventName = keyof typeof aiStreamEventSchemas
export type AiStreamEvent = {
  [K in AiStreamEventName]: { event: K; data: z.infer<(typeof aiStreamEventSchemas)[K]> }
}[AiStreamEventName]

export const AI_STREAM_PROTOCOL_VERSION = 1

/** GET /api/ai/assistant — whether the caller can use the assistant right now, without a model call. */
export const aiAvailabilitySchema = z.object({
  available: z.boolean(),
  /** Why not, when `available` is false. */
  reason: z.enum(['ai_disabled', 'ai_not_configured', 'demo_read_only', 'trial_expired']).nullable(),
  /** True in the public demo when the read-only assistant is enabled there. */
  demo: z.boolean(),
  provider: z.enum(['anthropic', 'openai_compatible']).nullable(),
  model: z.string().nullable(),
  /** Which other AI features the organisation's provider can serve. */
  supports: z.object({ pdf: z.boolean(), images: z.boolean(), streaming: z.boolean() }),
  /** Tokens left today for the organisation (null when unknown). */
  budgetRemaining: z.number().nullable(),
  locale: z.enum(['en', 'zh', 'th']),
  ai_label: z.string(),
})
export type AiAvailability = z.infer<typeof aiAvailabilitySchema>

// ─── Draft ─────────────────────────────────────────────────────────────────

export const AI_DRAFT_ACTIONS = ['draft', 'rewrite', 'shorten', 'expand', 'formal', 'translate'] as const
export type AiDraftAction = (typeof AI_DRAFT_ACTIONS)[number]

export const AI_DRAFT_FRAMEWORKS = [
  'gri',
  'csrd',
  'tcfd',
  'cdp',
  'issb',
  'cn-sse',
  'cn-csds',
  'hkex-esg',
  'cass-esg',
] as const
export type AiDraftFramework = (typeof AI_DRAFT_FRAMEWORKS)[number]

export const AI_DRAFT_SELECTION_MAX_CHARS = 12_000

export const aiDraftRequestSchema = z
  .object({
    /** What to do. Default 'draft'. Every action except 'draft' needs `selection`. */
    action: z.enum(AI_DRAFT_ACTIONS).optional(),
    framework: z.enum(AI_DRAFT_FRAMEWORKS).optional(),
    /** The disclosure being written (grounds the draft in that item's approved values). */
    questionnaireItemId: guid.optional(),
    /** Or a section name / code prefix, e.g. "GRI 305 Emissions". */
    section: z.string().min(1).max(200).optional(),
    /** Year whose approved values may be cited. Default: the organisation's latest reporting year. */
    reportingYear: z.number().int().min(2000).max(2100).optional(),
    /** Restrict grounding to one unit of the organisation. */
    entityId: guid.optional(),
    /** The user's text for rewrite / shorten / expand / formal / translate. */
    selection: z.string().min(1).max(AI_DRAFT_SELECTION_MAX_CHARS).optional(),
    /** Free instruction from the prompt field ("focus on the Scope 2 reduction"). */
    instruction: z.string().max(1000).optional(),
    /**
     * For 'translate'. Default: `outputLanguage` when given, else the other of
     * en / zh relative to the caller's language.
     */
    targetLanguage: z.enum(['en', 'zh']).optional(),
    /**
     * The language the text is written in, for every action: the language of
     * the report or disclosure it is going into. Default: the caller's UI
     * language. Lets an English-locale user draft into a Chinese report.
     */
    outputLanguage: z.enum(['en', 'zh']).optional(),
    tone: z.enum(['formal', 'narrative', 'concise']).optional(),
  })
  .refine((b) => Boolean(b.questionnaireItemId || b.section || b.selection), {
    error: 'questionnaireItemId, section or selection is required',
    path: ['section'],
  })
  .refine((b) => !b.action || b.action === 'draft' || Boolean(b.selection), {
    error: 'selection is required for this action',
    path: ['selection'],
  })
export type AiDraftRequest = z.infer<typeof aiDraftRequestSchema>

/** Draft text as runs: plain text, or a cited value rendered from stored data. */
export const aiDraftSegmentSchema = z.union([
  z.object({ t: z.literal('text'), text: z.string() }),
  z.object({ t: z.literal('cite'), key: z.string(), text: z.string() }),
])
export type AiDraftSegment = z.infer<typeof aiDraftSegmentSchema>

export const aiDraftResponseSchema = aiLabelSchema.extend({
  /** Id to pass to POST /api/ai/insert-draft. Null when the draft could not be stored. */
  draftId: z.string().nullable(),
  action: z.enum(AI_DRAFT_ACTIONS),
  /** The whole draft as plain text (cited values written out). */
  text: z.string(),
  /** The same text as runs; `cite` runs carry the citation key and the exact stored figure. */
  segments: z.array(aiDraftSegmentSchema),
  /** The approved values the text uses, in order of first use. */
  citations: z.array(aiCitationSchema),
  /** Numerals the model wrote itself that match no cited value, the selection or the instruction. */
  numerals: aiNumeralCheckSchema,
  grounding: z.object({
    reportingYear: z.number().nullable(),
    /** Approved values offered to the model. 0 = nothing approved yet for this scope. */
    sources: z.number(),
  }),
  usage: aiUsageSchema,
})
export type AiDraftResponse = z.infer<typeof aiDraftResponseSchema>

// ─── Insert an accepted draft into a report section ────────────────────────

export const aiInsertDraftRequestSchema = z.object({
  draftId: guid,
  /** Report section (report_sections.id) the text goes into. */
  sectionId: guid,
  /** The section revision the client last saw (optimistic concurrency, as save-section). */
  baseRevision: z.number().int().min(0),
  /** Insert after this block; omitted = append at the end. */
  afterBlockId: z.string().min(1).max(64).optional(),
  /** Replace these blocks (the selection the draft rewrites) instead of adding. */
  replaceBlockIds: z.array(z.string().min(1).max(64)).max(50).optional(),
})
export type AiInsertDraftRequest = z.infer<typeof aiInsertDraftRequestSchema>

export const aiInsertDraftResponseSchema = aiLabelSchema.extend({
  /** New section revision. */
  revision: z.number(),
  /** Ids of the blocks that now hold the AI text (in order). */
  blockIds: z.array(z.string()),
  /** Report citations created for the cited values (report_citations.id). */
  citationIds: z.array(z.string()),
})
export type AiInsertDraftResponse = z.infer<typeof aiInsertDraftResponseSchema>

/** GET /api/ai/insert-draft?section_id=… — which blocks of a section hold AI-generated text. */
export const aiSectionProvenanceSchema = z.object({
  sectionId: z.string(),
  ai_label: z.string(),
  blocks: z.array(
    z.object({
      blockId: z.string(),
      draftId: z.string(),
      action: z.enum(AI_DRAFT_ACTIONS),
      ai_provider: z.string().nullable(),
      ai_model: z.string().nullable(),
      insertedAt: z.string(),
      insertedByName: z.string().nullable(),
    }),
  ),
})
export type AiSectionProvenance = z.infer<typeof aiSectionProvenanceSchema>

// ─── Explain a value ───────────────────────────────────────────────────────

export const aiExplainValueRequestSchema = z.object({ assignmentId: guid })
export type AiExplainValueRequest = z.infer<typeof aiExplainValueRequestSchema>

export const aiExplainValueResponseSchema = aiLabelSchema.extend({
  assignmentId: z.string(),
  /** Short explanation; refers to sources as `[c1]`. */
  text: z.string(),
  citations: z.array(aiCitationSchema),
  numerals: aiNumeralCheckSchema,
  usage: aiUsageSchema,
})
export type AiExplainValueResponse = z.infer<typeof aiExplainValueResponseSchema>

// ─── Review summary ────────────────────────────────────────────────────────

export const aiReviewSummaryRequestSchema = z.object({
  assignmentId: guid,
  /** Ignore the stored summary for this version and ask the model again. */
  regenerate: z.boolean().optional(),
})
export type AiReviewSummaryRequest = z.infer<typeof aiReviewSummaryRequestSchema>

export const aiReviewPointSchema = z.object({
  kind: z.enum(['change', 'anomaly', 'evidence', 'note']),
  text: z.string(),
})

export const aiReviewSummaryResponseSchema = aiLabelSchema.extend({
  assignmentId: z.string(),
  /** The assignment version the summary describes; a newer version gets a new summary. */
  rowVersion: z.number(),
  cached: z.boolean(),
  generatedAt: z.string(),
  /** One or two sentences. */
  summary: z.string(),
  points: z.array(aiReviewPointSchema),
  /** Computed by the server, not by the model. */
  facts: z.object({
    status: z.string(),
    value: z.string().nullable(),
    unit: z.string().nullable(),
    priorValue: z.string().nullable(),
    priorYear: z.number().nullable(),
    /** Change against the prior year, e.g. 12.4 for +12.4%. */
    deltaPct: z.number().nullable(),
    evidenceCount: z.number(),
    anomalies: z.array(z.object({ type: z.string(), severity: z.string(), headline: z.string() })),
  }),
  citations: z.array(aiCitationSchema),
  numerals: aiNumeralCheckSchema,
  usage: aiUsageSchema,
})
export type AiReviewSummaryResponse = z.infer<typeof aiReviewSummaryResponseSchema>

// ─── Gap analysis (request) ────────────────────────────────────────────────

/** POST /api/ai/analyze-gaps. The stored answer is keyed by question + scope, year, framework and language. */
export const aiGapAnalysisRequestSchema = z.object({
  frameworkId: z.string().min(1).max(40),
  /** The framework's display name as the interface shows it; the model reads it next to the id. */
  frameworkName: z.string().min(1).max(200).optional(),
  reportingYear: z.number().int().min(2000).max(2100),
  question: z.string().min(1).max(2000),
  scope: z.enum(['gaps', 'coverage', 'quality', 'custom']).optional(),
  /** Ignore the stored answer and ask the model again. */
  regenerate: z.boolean().optional(),
})
export type AiGapAnalysisRequest = z.infer<typeof aiGapAnalysisRequestSchema>
