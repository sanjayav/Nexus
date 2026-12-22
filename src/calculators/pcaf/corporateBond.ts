import type { PcafAssetCalculator } from './index'
import { computeCorporateBond, SECTOR_OPTIONS, PCAF_METHODOLOGY_URL } from '../../../shared/calc/pcaf'

/**
 * PCAF Asset Class A — Corporate bonds (mirrors listed equity math).
 *
 * Kept as a separate registry entry so the UI surfaces it distinctly under
 * fixed income, but shares the listed-equity calculation formula:
 * financed emissions = (reported or estimated) × outstanding / EVIC.
 */
export const corporateBond: PcafAssetCalculator = {
  id: 'pcaf_corporate_bond',
  assetClass: 'corporate_bond',
  name: 'Corporate Bonds',
  description: 'PCAF Standard A. Same EVIC-based attribution as listed equity, applied to held bond face value.',
  inputs: [
    { key: 'counterpartyName', label: 'Issuer', type: 'text', required: true },
    {
      key: 'counterpartySector',
      label: 'GICS sector',
      type: 'select',
      options: SECTOR_OPTIONS,
      required: true,
    },
    { key: 'outstandingAmount', label: 'Bond holding value', unit: 'USD', type: 'number', required: true },
    {
      key: 'evic',
      label: 'Issuer EVIC',
      unit: 'USD',
      type: 'number',
      help: 'Enterprise Value Including Cash of the issuer.',
    },
    { key: 'reportedEmissions', label: 'Reported S1+S2 emissions', unit: 'tCO2e', type: 'number' },
    { key: 'reportedScope3', label: 'Reported Scope 3 emissions', unit: 'tCO2e', type: 'number' },
    {
      key: 'verifiedByThirdParty',
      label: 'Emissions independently verified?',
      type: 'boolean',
      default: false,
    },
  ],
  compute: computeCorporateBond,
  methodologyUrl: PCAF_METHODOLOGY_URL,
}
