/**
 * Double-materiality rules (pure, unit-tested): the CSRD topic universe, the
 * full-row upsert body, verdicts against the threshold and the CN-SSE topic
 * roll-up (each exchange topic takes the highest score of the topics mapped to it).
 */
import type { TFunction } from 'i18next'
import type { PillTone } from '../../../ui'
import type { Topic, TopicBody } from './api'
import { cnSseCodeOf, isCnSsePresetName } from '../components/cnSseTopics'

export const CSRD_TOPIC_UNIVERSE = [
  { name: 'E1 Climate Change', category: 'Environmental' },
  { name: 'E2 Pollution', category: 'Environmental' },
  { name: 'E3 Water and Marine Resources', category: 'Environmental' },
  { name: 'E4 Biodiversity and Ecosystems', category: 'Environmental' },
  { name: 'E5 Resource Use and Circular Economy', category: 'Environmental' },
  { name: 'S1 Own Workforce', category: 'Social' },
  { name: 'S2 Workers in Value Chain', category: 'Social' },
  { name: 'S3 Affected Communities', category: 'Social' },
  { name: 'S4 Consumers and End-Users', category: 'Social' },
  { name: 'G1 Business Conduct', category: 'Governance' },
] as const

export const TOPIC_CATEGORIES = ['Environmental', 'Social', 'Governance', 'Economic'] as const

export const STAKEHOLDER_GROUPS = [
  'investors',
  'employees',
  'customers',
  'suppliers',
  'regulators',
  'civil_society',
] as const

/** Default threshold on the 1–5 scale when the organisation has not set one. */
export const DEFAULT_THRESHOLD = 3

/**
 * Display label for a topic. Presets (CSRD universe, CN-SSE 21 topics) are
 * stored with a stable English name used for de-duplication; show the
 * localised name. Custom topics are user content — shown as-is.
 */
export function topicLabel(name: string, t: TFunction): string {
  if (isCnSsePresetName(name)) return t(`materiality.cnsse.topics.${name.slice(7)}`, { defaultValue: name })
  const code = /^([ESG]\d)\s/.exec(name)?.[1]
  if (code && CSRD_TOPIC_UNIVERSE.some((p) => p.name === name))
    return t(`materiality.topics.${code}`, { defaultValue: name })
  return name
}

/**
 * The upsert endpoint REPLACES every column on update, so always send the
 * whole row merged with the patch (sending only the changed field wipes the
 * other scores, the category, the linked codes and the status).
 */
export function topicBody(tp: Topic, patch: Partial<Topic> = {}): TopicBody {
  const next = { ...tp, ...patch }
  const scored = next.impact_score != null && next.financial_score != null
  return {
    id: next.id,
    framework_id: next.framework_id,
    topic_name: next.topic_name,
    topic_category: next.topic_category,
    linked_gri_codes: next.linked_gri_codes ?? [],
    impact_score: next.impact_score,
    financial_score: next.financial_score,
    likelihood: next.likelihood,
    severity: next.severity,
    time_horizon: next.time_horizon,
    threshold: next.threshold,
    rationale: next.rationale,
    dma_status: next.dma_status === 'identified' && scored ? 'assessed' : next.dma_status,
  }
}

export type Verdict = 'double' | 'financial' | 'impact' | 'not' | 'unassessed'

export const VERDICT_TONE: Record<Verdict, PillTone> = {
  double: 'brand',
  financial: 'success',
  impact: 'success',
  not: 'neutral',
  unassessed: 'warning',
}

export function verdictOf(financial: number | null, impact: number | null, threshold: number): Verdict {
  if (financial == null || impact == null) return 'unassessed'
  const fm = financial >= threshold
  const im = impact >= threshold
  if (fm && im) return 'double'
  if (fm) return 'financial'
  if (im) return 'impact'
  return 'not'
}

export const isScored = (tp: Topic) => tp.impact_score != null && tp.financial_score != null
export const isMaterial = (tp: Topic) => tp.is_material === true || tp.dma_status === 'material'

/** Topics of the active framework (topics without a framework belong to every framework). */
export function topicsForFramework(topics: Topic[], frameworkId: string): Topic[] {
  return topics.filter((tp) => !tp.framework_id || tp.framework_id === frameworkId)
}

export function thresholdOf(topics: Topic[]): number {
  return topics.find((tp) => tp.threshold != null)?.threshold ?? DEFAULT_THRESHOLD
}

export interface MaterialitySummary {
  total: number
  scored: number
  material: number
  /** Share of topics scored on both axes, 0–100. */
  scoredPct: number
}

export function summarise(topics: Topic[]): MaterialitySummary {
  const scored = topics.filter(isScored).length
  return {
    total: topics.length,
    scored,
    material: topics.filter(isMaterial).length,
    scoredPct: topics.length === 0 ? 0 : Math.round((scored / topics.length) * 100),
  }
}

/** The topics mapped to one CN-SSE exchange topic and its scores (max per axis). */
export function cnTopicScores(topics: Topic[], code: string): { mapped: Topic[]; f: number | null; i: number | null } {
  const mapped = topics.filter((tp) => cnSseCodeOf(tp.linked_gri_codes) === code)
  const fin = mapped.map((tp) => tp.financial_score).filter((v): v is number => v != null)
  const imp = mapped.map((tp) => tp.impact_score).filter((v): v is number => v != null)
  return { mapped, f: fin.length ? Math.max(...fin) : null, i: imp.length ? Math.max(...imp) : null }
}

/** Latest concern rating per (topic, group) — the API lists newest first. */
export function latestRating(
  ratings: Array<{ topic_id: string; stakeholder_group: string; concern_rating: number }>,
  topicId: string,
  group: string,
): number | null {
  return ratings.find((s) => s.topic_id === topicId && s.stakeholder_group === group)?.concern_rating ?? null
}
