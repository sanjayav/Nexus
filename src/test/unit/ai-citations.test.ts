/**
 * AI text → what is drawn (src/components/ai/citations.ts): source numbering,
 * unmatched numerals, blocks.
 */
import { describe, expect, it } from 'vitest'
import { citedInOrder, toBlocks, toRuns, trimPartialMarker } from '../../components/ai/citations'
import { CITE_EVIDENCE, CITE_SCOPE1 } from '../aiFixtures'

const C3 = { ...CITE_SCOPE1, key: 'c3', id: 'ap-3', label: 'Scope 2' }
const all = [CITE_SCOPE1, CITE_EVIDENCE, C3]

describe('citations', () => {
  it('numbers sources by first reference, not by key', () => {
    const text = 'B [c3]. A [c1]. B again [c3].'
    expect(citedInOrder(text, all).map((c) => c.key)).toEqual(['c3', 'c1'])
    const cites = toRuns(text, all).flatMap((r) => (r.t === 'cite' ? [[r.n, r.citation.key]] : []))
    expect(cites).toEqual([
      [1, 'c3'],
      [2, 'c1'],
      [1, 'c3'],
    ])
  })

  it('drops a marker that has no source rather than showing it', () => {
    const runs = toRuns('Known [c1], unknown [c9].', all)
    expect(runs.filter((r) => r.t === 'cite')).toHaveLength(1)
    expect(runs.map((r) => (r.t === 'text' ? r.text : '')).join('')).toBe('Known, unknown.')
  })

  it('marks unmatched numerals by the offsets the server gives', () => {
    const text = 'Emissions fell 12.5% to 1,284.6 [c1].'
    const start = text.indexOf('12.5%')
    const runs = toRuns(text, all, [{ text: '12.5%', start, end: start + 5 }])
    expect(runs).toContainEqual({ t: 'flag', text: '12.5%' })
    expect(runs.map((r) => (r.t === 'cite' ? '' : r.text)).join('')).toBe('Emissions fell 12.5% to 1,284.6.')
  })

  it('ignores an impossible numeral range', () => {
    expect(toRuns('abc', [], [{ text: 'x', start: 2, end: 99 }])).toEqual([{ t: 'text', text: 'abc' }])
  })

  it('holds back a marker cut off by the stream', () => {
    expect(trimPartialMarker('Scope 1 was 12 [c')).toBe('Scope 1 was 12 ')
    expect(trimPartialMarker('Scope 1 was 12 [c1')).toBe('Scope 1 was 12 ')
    expect(trimPartialMarker('Scope 1 was 12 [c1]')).toBe('Scope 1 was 12 [c1]')
  })

  it('splits lines into paragraphs, list items and headings without interpreting markup', () => {
    const blocks = toBlocks(toRuns('## Summary\nFirst **bold** line [c1]\n\n- one\n- two <b>x</b>', all))
    expect(blocks.map((b) => b.kind)).toEqual(['h', 'p', 'li', 'li'])
    expect(blocks[0]?.runs).toEqual([{ t: 'text', text: 'Summary' }])
    expect(blocks[1]?.runs[0]).toEqual({ t: 'text', text: 'First bold line' })
    expect(blocks[3]?.runs).toEqual([{ t: 'text', text: 'two <b>x</b>' }])
  })
})
