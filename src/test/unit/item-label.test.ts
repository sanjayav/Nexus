/**
 * itemLabel (src/lib/itemLabel.ts): the localised display title of a
 * questionnaire item, with greenhouse-gas formulae subscripted on the way out.
 */
import { describe, expect, it } from 'vitest'
import { itemLabel } from '../../lib/itemLabel'

describe('itemLabel', () => {
  const item = { line_item: 'Biogenic CO2 emissions (tCO2e)', line_item_zh: '生物源 CO2 排放（tCO2e）' }

  it('shows the Chinese title under zh and the canonical one otherwise', () => {
    expect(itemLabel(item, 'zh-CN')).toBe('生物源 CO₂ 排放（tCO₂e）')
    expect(itemLabel(item, 'en')).toBe('Biogenic CO₂ emissions (tCO₂e)')
    expect(itemLabel({ line_item: 'Employees' }, 'zh')).toBe('Employees')
    expect(itemLabel({ lineItem: 'N2O and CH4', lineItemZh: null }, 'zh')).toBe('N₂O and CH₄')
  })

  it('leaves codes and plain titles alone and never throws on an empty item', () => {
    expect(itemLabel({ line_item: 'CN2026 filing under ISO 14064' }, 'en')).toBe('CN2026 filing under ISO 14064')
    expect(itemLabel({}, 'en')).toBe('')
  })
})
