/**
 * PCAF (Partnership for Carbon Accounting Financials) calculator registry.
 *
 * One entry per asset class. Each calculator declares the inputs the user
 * sees in the AssetCalculator form + a pure `compute(inputs)` function that
 * returns financed emissions, attribution factor, and a PCAF data-quality
 * score (1 = best, 5 = worst).
 *
 * The math lives in shared/calc/pcaf.ts so it runs identically client-side
 * (preview while typing) and server-side (POST /api/pcaf/calculate).
 */
import type { PcafAssetClass, PcafResult } from '../../../shared/calc/pcaf'

export type { PcafAssetClass, PcafDataQuality, PcafResult } from '../../../shared/calc/pcaf'
export { PCAF_METHODOLOGY_URL, toNum, toBool, safeAttribution, emissionsDataQuality } from '../../../shared/calc/pcaf'

export type PcafInputType = 'number' | 'text' | 'select' | 'boolean'

export interface PcafInput {
  key: string
  label: string
  type: PcafInputType
  unit?: string
  required?: boolean
  options?: string[]
  default?: string | number | boolean
  help?: string
}

export interface PcafAssetCalculator {
  id: string
  assetClass: PcafAssetClass
  name: string
  description: string
  inputs: PcafInput[]
  compute: (inputs: Record<string, unknown>) => PcafResult
  methodologyUrl: string
}

// Registry lives in ./registry.ts. Importing it from this barrel would
// re-introduce a circular import (registry imports the asset-class files,
// each of which imports from this module) — consumers should import the
// array directly: `import { PCAF_CALCULATORS } from '...pcaf/registry'`.
