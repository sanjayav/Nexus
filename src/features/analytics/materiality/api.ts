/**
 * Double materiality assessment (api/materiality): topics with their scores,
 * impacts / risks / opportunities (IROs), stakeholder concern ratings and the
 * finalise action that stamps the verdict on every topic.
 */
import { request } from '../../../lib/http/client'

export type TimeHorizon = 'short' | 'medium' | 'long'
export type DmaStatus = 'identified' | 'assessed' | 'material' | 'not_material' | 'pending_review'
export type IroType = 'impact' | 'risk' | 'opportunity'

export interface Topic {
  id: string
  framework_id: string
  topic_name: string
  topic_category: string | null
  linked_gri_codes: string[] | null
  impact_score: number | null
  financial_score: number | null
  likelihood: number | null
  severity: number | null
  time_horizon: TimeHorizon | null
  is_material: boolean | null
  threshold: number | null
  dma_status: DmaStatus
  rationale: string | null
}

export interface Iro {
  id: string
  topic_id: string
  type: IroType
  description: string
  severity: number | null
  likelihood: number | null
  time_horizon: string | null
  scope: string | null
  created_at: string
}

export interface StakeholderRating {
  id: string
  topic_id: string
  stakeholder_group: string
  concern_rating: number
  notes: string | null
  created_at: string
}

export interface MaterialityData {
  topics: Topic[]
  iros: Iro[]
  stakeholders: StakeholderRating[]
}

/** Topic upsert body — the endpoint replaces every column, so send the whole row. */
export interface TopicBody {
  id?: string
  framework_id: string
  topic_name: string
  topic_category: string | null
  linked_gri_codes: string[]
  impact_score?: number | null
  financial_score?: number | null
  likelihood?: number | null
  severity?: number | null
  time_horizon?: TimeHorizon | null
  threshold?: number | null
  rationale?: string | null
  dma_status: DmaStatus
}

export interface IroBody {
  topic_id: string
  type: IroType
  description: string
  severity: number
  likelihood: number
  time_horizon: TimeHorizon
}

export interface FinalizeResult {
  count: number
  material: number
  notMaterial: number
}

/** Postgres NUMERIC columns arrive as strings; scores are numbers to the UI. */
const num = (v: unknown): number | null => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function normaliseTopic(raw: Topic): Topic {
  return {
    ...raw,
    linked_gri_codes: Array.isArray(raw.linked_gri_codes) ? raw.linked_gri_codes : [],
    impact_score: num(raw.impact_score),
    financial_score: num(raw.financial_score),
    likelihood: num(raw.likelihood),
    severity: num(raw.severity),
    threshold: num(raw.threshold),
  }
}

export const materialityApi = {
  async load(): Promise<MaterialityData> {
    const data = await request<Partial<MaterialityData>>('/materiality')
    return {
      topics: (data.topics ?? []).map(normaliseTopic),
      iros: data.iros ?? [],
      stakeholders: data.stakeholders ?? [],
    }
  },
  saveTopic: (body: TopicBody) => request<{ ok: boolean; id: string }>('/materiality', { method: 'POST', json: body }),
  addIro: (body: IroBody) => request<{ ok: boolean; id: string }>('/materiality/iro', { method: 'POST', json: body }),
  rateStakeholder: (body: { topic_id: string; stakeholder_group: string; concern_rating: number }) =>
    request<{ ok: boolean; id: string }>('/materiality/stakeholder', { method: 'POST', json: body }),
  async finalize(): Promise<FinalizeResult> {
    const r = await request<{ count?: number; topics?: Array<{ is_material: boolean | null }> }>(
      '/materiality/finalize',
      { method: 'POST', json: {} },
    )
    const topics = r.topics ?? []
    const material = topics.filter((x) => x.is_material === true).length
    return { count: r.count ?? topics.length, material, notMaterial: topics.length - material }
  },
}
