import { describe, expect, it } from 'vitest'
import { compareCodes, orderItems, subsectionCode } from '../../lib/itemOrder'

const it_ = (id: string, section: string, code: string | null, subsection = `${code ?? 'Narrative'} x`) => ({
  id,
  section,
  subsection,
  gri_code: code,
})

describe('itemOrder', () => {
  it('compares disclosure codes numerically, segment by segment', () => {
    expect(['2-10', '2-2', '2-1', '305-10', '305-1', 'E1-10', 'E1-5'].sort(compareCodes)).toEqual([
      '2-1',
      '2-2',
      '2-10',
      '305-1',
      '305-10',
      'E1-5',
      'E1-10',
    ])
  })

  it('keeps section arrival order and line order inside a disclosure', () => {
    const order = orderItems([
      it_('a', 'GRI 2', '2-10'),
      it_('b', 'GRI 2', '2-2'),
      it_('c', 'GRI 305', '305-1'),
      it_('d', 'GRI 2', '2-1'),
      it_('e', 'GRI 2', '2-2'),
    ]).map((i) => i.id)
    expect(order).toEqual(['d', 'b', 'e', 'a', 'c'])
  })

  it('falls back to the subsection when an item has no code', () => {
    expect(subsectionCode(it_('x', 'S', null, 'Governance overview'))).toBe('Govern')
    expect(subsectionCode(it_('y', 'S', 'E1-6'))).toBe('E1-6')
  })

  it('does not mutate its input', () => {
    const input = [it_('a', 'S', '2-2'), it_('b', 'S', '2-1')]
    orderItems(input)
    expect(input.map((i) => i.id)).toEqual(['a', 'b'])
  })
})
