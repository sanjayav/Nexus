/**
 * AI assistance (api/ai/*): report drafting, evidence extraction,
 * emission-factor matching, anomaly narratives and gap analysis. Every
 * response carries the mandatory AI-content label (AiGeneratedLabel).
 */
import { ApiError, request } from '../http/client'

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

/** Framework ids accepted by POST /api/ai/draft. */
export type AiDraftFramework = 'gri' | 'csrd' | 'tcfd' | 'cdp' | 'issb' | 'cn-sse' | 'cn-csds' | 'hkex-esg' | 'cass-esg'

export interface AiDraftResponse extends AiGeneratedLabel {
  text: string
  usage: AiDraftUsage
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
  draft: (data: { framework: AiDraftFramework | string; section: string; tone?: string }) =>
    request<AiDraftResponse>('/ai/draft', {
      method: 'POST',
      json: data,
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
