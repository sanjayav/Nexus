/**
 * An AI draft as hunks against the user's text (src/components/ai/proposal.ts):
 * building, per-hunk and bulk decisions, the resulting text, and numerals the
 * server could not match to an approved value.
 */
import { describe, expect, it } from 'vitest'
import {
  buildProposal,
  decideAll,
  draftRuns,
  draftSources,
  hunksOf,
  proposalProgress,
  resolveProposal,
  type DraftLike,
} from '../../components/ai/proposal'
import { CITE_SCOPE1 } from '../aiFixtures'

const plain = (text: string): DraftLike => ({
  text,
  segments: [{ t: 'text', text }],
  citations: [],
  numerals: { verified: true, unverified: [] },
})

describe('buildProposal', () => {
  const original = 'We cut emissions this year. Our teams worked hard on many projects across the group.'
  const proposed = 'We reduced emissions this year. Our teams worked hard on several projects across the group.'

  it('finds the changed words and leaves the rest alone', () => {
    const parts = buildProposal(original, plain(proposed))
    const hunks = hunksOf(parts)
    expect(hunks.map((h) => [h.before, h.after])).toEqual([
      ['cut', 'reduced'],
      ['many', 'several'],
    ])
    expect(parts.flatMap((p) => (p.t === 'same' ? [p.text] : []))).toContain(' projects across the group.')
  })

  it('resolves to the original, the proposal, or a mix, hunk by hunk', () => {
    const parts = buildProposal(original, plain(proposed))
    expect(resolveProposal(parts, {})).toBe(original)
    expect(resolveProposal(parts, { 0: 'reject', 1: 'reject' })).toBe(original)
    expect(resolveProposal(parts, { 0: 'accept', 1: 'accept' })).toBe(proposed)
    expect(resolveProposal(parts, { 0: 'accept', 1: 'reject' })).toBe(
      'We reduced emissions this year. Our teams worked hard on many projects across the group.',
    )
  })

  it('joins changes a few words apart in one sentence into one hunk', () => {
    const parts = buildProposal(
      'We cut emissions a lot this year. Our teams worked hard.',
      plain('We reduced emissions significantly this year. Our teams worked hard.'),
    )
    expect(hunksOf(parts).map((h) => [h.before, h.after])).toEqual([
      ['cut emissions a lot', 'reduced emissions significantly'],
    ])
  })

  it('compares by paragraph when little of the text survives', () => {
    const a = 'Our company did many things for the climate.\n\nPeople matter to us as well.'
    const b = 'Emissions fell across all sites.\n\nStaff turnover stayed below target.'
    const parts = buildProposal(a, plain(b))
    expect(hunksOf(parts).map((h) => [h.before, h.after])).toEqual([
      ['Our company did many things for the climate.\n\n', 'Emissions fell across all sites.\n\n'],
      ['People matter to us as well.', 'Staff turnover stayed below target.'],
    ])
    expect(resolveProposal(parts, { 0: 'accept', 1: 'reject' })).toBe(
      'Emissions fell across all sites.\n\nPeople matter to us as well.',
    )
  })

  it('treats a rewritten sentence next to untouched text as one change', () => {
    const a = 'Our company did many things for the climate.\n\nWe also care about people.'
    const b = 'Emissions fell across all sites.\n\nWe also care about people.'
    const parts = buildProposal(a, plain(b))
    expect(hunksOf(parts).map((h) => [h.before, h.after])).toEqual([
      ['Our company did many things for the climate', 'Emissions fell across all sites'],
    ])
    expect(resolveProposal(parts, { 0: 'accept' })).toBe(b)
  })

  it('offers each paragraph of a draft from nothing as its own addition', () => {
    const text = 'First paragraph.\n\nSecond paragraph.\n\nThird.'
    const parts = buildProposal('', plain(text))
    const hunks = hunksOf(parts)
    expect(hunks).toHaveLength(3)
    expect(hunks.every((h) => h.before === '')).toBe(true)
    expect(resolveProposal(parts, { 0: 'accept', 1: 'reject', 2: 'accept' })).toBe('First paragraph.\n\nThird.')
    expect(resolveProposal(parts, {})).toBe('')
  })

  it('translations are always compared by paragraph', () => {
    const parts = buildProposal('We reduced emissions.', plain('我们减少了排放。'), 'paragraph')
    expect(hunksOf(parts)).toHaveLength(1)
  })

  it('handles Chinese text character by character', () => {
    const parts = buildProposal(
      '本年度排放量有所下降，各基地均完成目标。',
      plain('本年度排放量明显下降，各基地均完成目标。'),
    )
    expect(hunksOf(parts).map((h) => [h.before, h.after])).toEqual([['有所', '明显']])
  })
})

describe('cited values and unmatched numerals', () => {
  const draft: DraftLike = {
    text: 'Scope 1 emissions were 1,284.6 tCO₂e, down 12.5% on the year.',
    segments: [
      { t: 'text', text: 'Scope 1 emissions were ' },
      { t: 'cite', key: 'v1', text: '1,284.6 tCO₂e' },
      { t: 'text', text: ', down 12.5% on the year.' },
    ],
    citations: [{ ...CITE_SCOPE1, key: 'v1' }],
    numerals: { verified: false, unverified: [{ text: '12.5%', start: 43, end: 48 }] },
  }

  it('keeps a cited value whole and numbers its source', () => {
    expect(draft.text.slice(43, 48)).toBe('12.5%')
    const runs = draftRuns(draft)
    expect(runs).toContainEqual({ t: 'cite', text: '1,284.6 tCO₂e', n: 1, citation: draft.citations[0] })
    expect(runs).toContainEqual({ t: 'flag', text: '12.5%' })
    expect(draftSources(draft)).toEqual([{ n: 1, citation: draft.citations[0] }])
  })

  it('never splits a cited value across a hunk boundary', () => {
    const parts = buildProposal('Scope 1 emissions were 1,284 tCO₂e this year.', draft)
    for (const h of hunksOf(parts)) {
      const cite = h.afterRuns.find((r) => r.t === 'cite')
      if (cite) expect(cite.text).toBe('1,284.6 tCO₂e')
      expect(h.after.includes('1,284.6') ? h.after.includes('1,284.6 tCO₂e') : true).toBe(true)
    }
  })

  it('knows which hunk carries the unmatched numeral', () => {
    const parts = buildProposal('', draft)
    expect(hunksOf(parts)[0]?.flagged).toEqual(['12.5%'])
  })

  it('"accept all" never accepts a hunk with an unmatched numeral', () => {
    const two: DraftLike = {
      text: 'Safe paragraph.\n\nDown 12.5% on the year.',
      segments: [{ t: 'text', text: 'Safe paragraph.\n\nDown 12.5% on the year.' }],
      citations: [],
      numerals: { verified: false, unverified: [{ text: '12.5%', start: 22, end: 27 }] },
    }
    const parts = buildProposal('', two)
    const after = decideAll(parts, {}, 'accept')
    expect(after).toEqual({ 0: 'accept' })
    expect(proposalProgress(parts, after)).toMatchObject({ total: 2, accepted: 1, pending: 1, pendingFlagged: 1 })
    expect(resolveProposal(parts, after)).toBe('Safe paragraph.\n\n')
    // Rejecting in bulk does decide it; accepting it takes its own explicit decision.
    expect(decideAll(parts, after, 'reject')).toEqual({ 0: 'accept', 1: 'reject' })
    expect(proposalProgress(parts, { ...after, 1: 'accept' })).toMatchObject({ pending: 0, acceptedFlagged: 1 })
  })

  it('bulk decisions keep what was already decided', () => {
    const parts = buildProposal('', plain('One.\n\nTwo.\n\nThree.'))
    expect(decideAll(parts, { 1: 'reject' }, 'accept')).toEqual({ 0: 'accept', 1: 'reject', 2: 'accept' })
  })
})
