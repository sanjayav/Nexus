import type { TFunction } from 'i18next'
import type { Topic } from '../../features/analytics/materiality/api'
import {
  DEFAULT_THRESHOLD,
  cnTopicScores,
  isMaterial,
  latestRating,
  summarise,
  thresholdOf,
  topicBody,
  topicLabel,
  topicsForFramework,
  verdictOf,
} from '../../features/analytics/materiality/model'
import { withCnSseCode } from '../../features/analytics/components/cnSseTopics'

const topic = (over: Partial<Topic> = {}): Topic => ({
  id: 't1',
  framework_id: 'gri',
  topic_name: 'E1 Climate Change',
  topic_category: 'Environmental',
  linked_gri_codes: [],
  impact_score: null,
  financial_score: null,
  likelihood: null,
  severity: null,
  time_horizon: null,
  is_material: null,
  threshold: null,
  dma_status: 'identified',
  rationale: null,
  ...over,
})

describe('materiality model', () => {
  it('classifies verdicts against the threshold on either axis', () => {
    expect(verdictOf(null, 4, 3)).toBe('unassessed')
    expect(verdictOf(4, 4, 3)).toBe('double')
    expect(verdictOf(3, 2, 3)).toBe('financial')
    expect(verdictOf(2, 5, 3)).toBe('impact')
    expect(verdictOf(2, 2, 3)).toBe('not')
  })

  it('sends the whole row on save and promotes identified topics once both axes are scored', () => {
    const tp = topic({ impact_score: 4, linked_gri_codes: null, rationale: 'kept' })
    const body = topicBody(tp, { financial_score: 2 })
    expect(body).toMatchObject({
      id: 't1',
      impact_score: 4,
      financial_score: 2,
      rationale: 'kept',
      linked_gri_codes: [],
      dma_status: 'assessed',
    })
    expect(topicBody(tp).dma_status).toBe('identified')
    expect(topicBody(topic({ dma_status: 'material', impact_score: 5, financial_score: 5 })).dma_status).toBe(
      'material',
    )
  })

  it('scopes topics to the active framework, keeping framework-less topics', () => {
    const ts = [topic({ id: 'a' }), topic({ id: 'b', framework_id: 'csrd' }), topic({ id: 'c', framework_id: '' })]
    expect(topicsForFramework(ts, 'gri').map((x) => x.id)).toEqual(['a', 'c'])
  })

  it('falls back to the default threshold', () => {
    expect(thresholdOf([])).toBe(DEFAULT_THRESHOLD)
    expect(thresholdOf([topic(), topic({ threshold: 3.5 })])).toBe(3.5)
  })

  it('summarises scored and material counts', () => {
    const ts = [
      topic({ impact_score: 4, financial_score: 4, is_material: true }),
      topic({ impact_score: 1, financial_score: 2, dma_status: 'material' }),
      topic({ impact_score: 3 }),
    ]
    expect(summarise(ts)).toEqual({ total: 3, scored: 2, material: 2, scoredPct: 67 })
    expect(summarise([])).toEqual({ total: 0, scored: 0, material: 0, scoredPct: 0 })
    expect(isMaterial(topic({ is_material: false }))).toBe(false)
  })

  it('rolls CN-SSE topics up to the highest mapped score per axis', () => {
    const ts = [
      topic({ id: 'a', linked_gri_codes: withCnSseCode([], 'CLIM'), financial_score: 2, impact_score: 5 }),
      topic({ id: 'b', linked_gri_codes: withCnSseCode(['GRI 305'], 'CLIM'), financial_score: 4, impact_score: null }),
      topic({ id: 'c', linked_gri_codes: withCnSseCode([], 'WAT'), financial_score: 1, impact_score: 1 }),
    ]
    const clim = cnTopicScores(ts, 'CLIM')
    expect(clim.mapped.map((x) => x.id)).toEqual(['a', 'b'])
    expect(clim).toMatchObject({ f: 4, i: 5 })
    expect(cnTopicScores(ts, 'BIO')).toMatchObject({ mapped: [], f: null, i: null })
  })

  it('reads the newest stakeholder rating (API lists newest first)', () => {
    const ratings = [
      { topic_id: 't1', stakeholder_group: 'investors', concern_rating: 5 },
      { topic_id: 't1', stakeholder_group: 'investors', concern_rating: 2 },
    ]
    expect(latestRating(ratings, 't1', 'investors')).toBe(5)
    expect(latestRating(ratings, 't1', 'employees')).toBeNull()
  })

  it('localises preset topic names and leaves custom topics as written', () => {
    const t = ((key: string) => `«${key}»`) as unknown as TFunction
    expect(topicLabel('E1 Climate Change', t)).toBe('«materiality.topics.E1»')
    expect(topicLabel('CN-SSE CLIM', t)).toBe('«materiality.cnsse.topics.CLIM»')
    expect(topicLabel('E9 Our own topic', t)).toBe('E9 Our own topic')
  })
})
