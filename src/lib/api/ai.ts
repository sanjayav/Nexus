/**
 * AI assistance (api/ai/*): the assistant, report drafting and insertion,
 * value explanations, review summaries, evidence extraction, emission-factor
 * matching, anomaly narratives and gap analysis. Every response carries the
 * mandatory AI-content label (AiGeneratedLabel). Request and response shapes
 * of the newer endpoints are the server's own contracts (shared/contracts/ai).
 * The assistant's event stream is read by ./aiStream.
 */
import type {
  AiAvailability,
  AiDraftRequest,
  AiDraftResponse,
  AiExplainValueResponse,
  AiInsertDraftRequest,
  AiInsertDraftResponse,
  AiReviewSummaryResponse,
  AiSectionProvenance,
} from '../../../shared/contracts/ai'
import { ApiError, request } from '../http/client'

export type {
  AiAction,
  AiAssistantMessage,
  AiAssistantResult,
  AiAvailability,
  AiCitation,
  AiDraftAction,
  AiDraftRequest,
  AiDraftResponse,
  AiDraftSegment,
  AiErrorCode,
  AiExplainValueResponse,
  AiInsertDraftRequest,
  AiInsertDraftResponse,
  AiLabelFields,
  AiNumeralCheck,
  AiPageContext,
  AiReviewSummaryResponse,
  AiSectionProvenance,
  AiToolStep,
  AiUnverifiedNumeral,
} from '../../../shared/contracts/ai'

/** A model call can take longer than the client's default 30 s. */
const MODEL_TIMEOUT_MS = 120_000

export interface AiDraftUsage {
  tokensIn?: number
  tokensOut?: number
  cached?: number
}

/**
 * Mandatory AI-content labelling fields present on every AI response
 * (CAC 《人工智能生成合成内容标识办法》). Render `ai_label` next to the text.
 */
export interface AiGeneratedLabel {
  ai_generated?: true
  ai_label?: string
  ai_provider?: 'anthropic' | 'openai_compatible' | null
  ai_model?: string | null
  locale?: 'en' | 'zh' | 'th'
}

/** Error codes returned by AI endpoints: 403 `ai_disabled`, 503 `ai_not_configured`. */
export function isAiDisabledError(err: unknown): err is ApiError {
  return err instanceof ApiError && err.status === 403 && err.code === 'ai_disabled'
}

export interface AiExtractionResult {
  /** UUID of the persisted `ai_extractions` row. Null when persistence failed
   *  but the inference itself succeeded — clients should still display the
   *  result, just skip the accept call. */
  id: string | null
  value: number
  unit: string | null
  period: string | null
  supplier: string | null
  confidence: number
  reasoning: string
  additionalNotes: string | null
}

export interface AiExtractionResponse extends AiGeneratedLabel {
  extraction: AiExtractionResult
  usage: AiDraftUsage
}

export interface AiExtractRequest {
  evidenceId: string
  questionnaireItemId?: string
  expectedUnit?: string
  expectedPeriod?: string
  lineItemHint?: string
}

// ── AI Emission-Factor matcher ────────────
export interface AiEfRow {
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
}

export interface AiEfAlternate {
  ef: AiEfRow
  confidence: number
  reasoning: string
}

export interface AiEfMatchResponse extends AiGeneratedLabel {
  match: {
    id: string | null
    ef: AiEfRow
    confidence: number
    reasoning: string
    alternates: AiEfAlternate[]
    overallNotes: string | null
  }
  usage: AiDraftUsage
}

export interface AiEfMatchRequest {
  vendorName: string
  spendCategory?: string
  region?: 'UK' | 'US' | 'EU' | 'GLOBAL' | 'IN' | 'CN' | 'JP' | 'AU' | 'CA' | 'DE' | 'FR'
  spendAmount?: number
  spendCurrency?: string
  scope?: 1 | 2 | 3
  category?: string
}

export const ai = {
  /** Whether the caller can use the assistant right now, and the label to show. No model call. */
  availability: (signal?: AbortSignal) => request<AiAvailability>('/ai/assistant', { signal }),
  draft: (data: AiDraftRequest, signal?: AbortSignal) =>
    request<AiDraftResponse>('/ai/draft', {
      method: 'POST',
      json: data,
      signal,
      timeoutMs: MODEL_TIMEOUT_MS,
    }),
  /** Put a stored draft into a report section; the server records which blocks are AI-generated. */
  insertDraft: (data: AiInsertDraftRequest) =>
    request<AiInsertDraftResponse>('/ai/insert-draft', { method: 'POST', json: data }),
  sectionProvenance: (sectionId: string, signal?: AbortSignal) =>
    request<AiSectionProvenance>('/ai/insert-draft', { query: { section_id: sectionId }, signal }),
  explainValue: (assignmentId: string, signal?: AbortSignal) =>
    request<AiExplainValueResponse>('/ai/explain-value', {
      method: 'POST',
      json: { assignmentId },
      signal,
      timeoutMs: MODEL_TIMEOUT_MS,
    }),
  reviewSummary: (assignmentId: string, opts: { regenerate?: boolean; signal?: AbortSignal } = {}) =>
    request<AiReviewSummaryResponse>('/ai/review-summary', {
      method: 'POST',
      json: { assignmentId, regenerate: opts.regenerate ?? false },
      signal: opts.signal,
      timeoutMs: MODEL_TIMEOUT_MS,
    }),
  extractEvidence: (data: AiExtractRequest) =>
    request<AiExtractionResponse>('/ai/extract-evidence', {
      method: 'POST',
      json: data,
    }),
  acceptExtraction: (data: { extractionId: string; assignmentId: string }) =>
    request<{ ok: true }>('/ai/accept-extraction', {
      method: 'POST',
      json: data,
    }),
  matchEf: (data: AiEfMatchRequest) =>
    request<AiEfMatchResponse>('/ai/match-ef', {
      method: 'POST',
      json: data,
    }),
  acceptEfMatch: (matchId: string) =>
    request<{ ok: true; id: string; acceptedAt: string }>('/ai/accept-ef-match', {
      method: 'POST',
      json: { matchId },
    }),
  narrateAnomaly: (anomalyId: string, regenerate?: boolean) =>
    request<AiNarrateAnomalyResponse>('/ai/narrate-anomaly', {
      method: 'POST',
      json: { anomalyId, regenerate: regenerate ?? false },
    }),
  listAnomaliesForNarration: () => request<{ anomalies: AiAnomalyListItem[] }>('/ai/narrate-anomaly'),
  analyzeGaps: (data: AiAnalyzeGapsRequest) =>
    request<AiAnalyzeGapsResponse>('/ai/analyze-gaps', {
      method: 'POST',
      json: data,
    }),
}

// ── AI Gap Analysis (Workiva "ESRS Intelligence" feature) ────────
export interface AiAnalyzeGapsRequest {
  frameworkId: string
  reportingYear: number
  question: string
  scope?: 'gaps' | 'coverage' | 'quality' | 'custom'
  regenerate?: boolean
}

export interface AiGapMissingItem {
  code: string
  lineItem: string
  why_critical: string
  estimated_effort: 'low' | 'medium' | 'high'
  suggested_owner_role?: string
}

export interface AiGapQualityIssue {
  code: string
  issue: string
}

export interface AiGapAnalysis {
  summary: string
  missingCount: number
  missingItems: AiGapMissingItem[]
  qualityIssues: AiGapQualityIssue[]
  recommendedNextSteps: string[]
}

export interface AiAnalyzeGapsResponse extends AiGeneratedLabel {
  id?: string | null
  analysis: AiGapAnalysis
  cached: boolean
  generatedAt: string
  coverage?: { required: number; filled: number; inProgress: number; missing: number }
  usage: AiDraftUsage
}

export interface AiNarrateAnomalyResponse extends AiGeneratedLabel {
  narrative: string
  generatedAt: string | null
  cached: boolean
  usage: AiDraftUsage
}

export interface AiAnomalyListItem {
  id: string
  facility_id: string | null
  facility_name: string | null
  type: string
  severity: 'info' | 'warning' | 'critical'
  title: string
  description: string | null
  scope: number | null
  metric: string | null
  expected_value: number | null
  actual_value: number | null
  deviation_pct: number | null
  status: 'open' | 'investigating' | 'resolved' | 'dismissed'
  detected_at: string
  ai_narrative: string | null
  ai_narrative_generated_at: string | null
}
