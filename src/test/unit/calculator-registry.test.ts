/**
 * Line-item calculators match the catalogue's disclosure codes ('305-1'), with
 * or without the standard's year, and scale kgCO2e to the item's unit.
 */
import { GRI_ITEMS } from '../../../db/seeds/reference/frameworks/gri'
import type { NexusQuestionnaireItem } from '../../lib/api/collection'
import { disclosureCode, findCalculator, fromKgCO2e, hasCalculator } from '../../calculators/registry'

const item = (over: Partial<NexusQuestionnaireItem>): NexusQuestionnaireItem => ({
  id: 'q',
  section: 'GRI 305',
  subsection: '305-1',
  gri_code: '305-1',
  line_item: 'Total direct (Scope 1) GHG emissions',
  unit: 'tCO2e',
  scope_split: null,
  default_workflow_role: 'FM',
  entry_mode_default: 'Calculator',
  target_fy2026: null,
  footnote_refs: [],
  reporting_scope: 'group',
  ...over,
})

const fromCatalogue = (code: string, line: RegExp) => {
  const row = GRI_ITEMS.find((r) => r.code === code && line.test(r.lineItem))
  if (!row) throw new Error(`GRI ${code} ${String(line)} not in the catalogue`)
  return item({ gri_code: row.code, line_item: row.lineItem, unit: row.unit, entry_mode_default: row.mode })
}

describe('calculator registry', () => {
  it('normalises disclosure codes', () => {
    expect(disclosureCode('305-1 (2016)')).toBe('305-1')
    expect(disclosureCode('GRI 305-1')).toBe('305-1')
    expect(disclosureCode(' 305-1 ')).toBe('305-1')
    expect(disclosureCode(null)).toBe('')
  })

  it('matches 305-1 as the catalogue stores it, and the legacy year-suffixed code', () => {
    expect(findCalculator(item({}))?.id).toBe('scope-1-fuel')
    expect(findCalculator(item({ gri_code: '305-1 (2016)' }))?.id).toBe('scope-1-fuel')
    expect(hasCalculator(item({ line_item: 'Biogenic CO2 emissions' }))).toBe(false)
  })

  it('finds a calculator for the GRI catalogue items that default to calculator mode', () => {
    expect(findCalculator(fromCatalogue('305-1', /^Total direct/))?.id).toBe('scope-1-fuel')
    expect(findCalculator(fromCatalogue('305-2', /location-based/))?.id).toBe('scope-2-electricity')
    expect(findCalculator(fromCatalogue('305-2', /market-based/))?.id).toBe('scope-2-electricity')
    expect(findCalculator(fromCatalogue('305-4', /intensity/))?.id).toBe('ghg-intensity')
    expect(findCalculator(fromCatalogue('302-3', /intensity/))?.id).toBe('energy-intensity')
    expect(findCalculator(fromCatalogue('403-9', /frequency rate/))?.id).toBe('injury-rate')
  })

  it('computes Scope 1 in the item unit (tCO2e), not kg', () => {
    const q = item({})
    const calc = findCalculator(q)!
    // 1 TJ natural gas × 56 100 kgCO2e/TJ = 56.1 tCO2e
    expect(calc.compute({ fuel: 'natural-gas', activity: '1', gwp: '1' }, q)).toBeCloseTo(56.1)
    expect(
      calc.compute({ fuel: 'natural-gas', activity: '1', gwp: '1' }, item({ unit: 'Million tons CO2e' })),
    ).toBeCloseTo(56.1e-6)
    expect(calc.compute({ fuel: 'natural-gas', activity: '' }, q)).toBeNull()
  })

  it('scales kgCO2e to every unit spelling in the catalogue', () => {
    expect(fromKgCO2e(1000, 'tCO2e')).toBe(1)
    expect(fromKgCO2e(1000, 'tonnes CO2e')).toBe(1)
    expect(fromKgCO2e(1000, 'Tons')).toBe(1)
    expect(fromKgCO2e(1000, 't')).toBe(1)
    expect(fromKgCO2e(1e9, 'MtCO2e')).toBe(1)
    expect(fromKgCO2e(1e9, 'Million tons CO2e')).toBe(1)
    expect(fromKgCO2e(5, 'kgCO2e')).toBe(5)
    expect(fromKgCO2e(5, null)).toBe(5)
  })

  it('reports energy intensity in GJ when the item asks for GJ', () => {
    const q = fromCatalogue('302-3', /intensity/)
    const calc = findCalculator(q)!
    // 1 000 000 MWh over 1 Mt = 1 MWh/t = 3.6 GJ/t
    expect(calc.compute({ energy: '1000000', production: '1' }, q)).toBeCloseTo(3.6)
  })
})
