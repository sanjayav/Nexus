import type { PcafAssetCalculator } from './index'
import {
  computeCommercialRealEstate,
  COMMERCIAL_BUILDING_OPTIONS,
  PCAF_METHODOLOGY_URL,
} from '../../../shared/calc/pcaf'

/**
 * PCAF Asset Class D — Commercial real estate.
 *
 * Financed emissions = building annual emissions × (loan / property value).
 * Building emissions come from (a) measured energy bills, (b) energy
 * certificate (EPC/Energy Star), or (c) floor area × type-average intensity.
 *
 * Data-quality hierarchy:
 *   1 — measured energy data + verified property value
 *   2 — energy certificate (EPC/EnergyStar) + property value
 *   3 — floor area × type intensity + property value
 *   4 — floor area × type intensity, value estimated
 *   5 — building data unknown, value estimated
 */
export const commercialRealEstate: PcafAssetCalculator = {
  id: 'pcaf_commercial_real_estate',
  assetClass: 'commercial_real_estate',
  name: 'Commercial Real Estate',
  description:
    'PCAF Standard D. Financed emissions = building annual emissions × (loan / property value). Prefer measured energy; fall back to certificates, then floor-area × type intensity.',
  inputs: [
    { key: 'counterpartyName', label: 'Building / borrower', type: 'text', required: true },
    {
      key: 'buildingType',
      label: 'Building type',
      type: 'select',
      options: COMMERCIAL_BUILDING_OPTIONS,
      required: true,
    },
    { key: 'outstandingAmount', label: 'Loan outstanding', unit: 'USD', type: 'number', required: true },
    { key: 'propertyValue', label: 'Property value', unit: 'USD', type: 'number' },
    { key: 'floorAreaM2', label: 'Floor area', unit: 'm²', type: 'number' },
    {
      key: 'measuredAnnualEmissions',
      label: 'Measured annual emissions',
      unit: 'tCO2e',
      type: 'number',
      help: 'From utility bills or energy certificate (DQ ≤ 2).',
    },
    {
      key: 'verifiedByThirdParty',
      label: 'Energy data independently verified?',
      type: 'boolean',
      default: false,
    },
  ],
  compute: computeCommercialRealEstate,
  methodologyUrl: PCAF_METHODOLOGY_URL,
}
