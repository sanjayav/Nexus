import type { PcafAssetCalculator } from './index'
import { computeListedEquity, SECTOR_OPTIONS, PCAF_METHODOLOGY_URL } from '../../../shared/calc/pcaf'

/**
 * PCAF Asset Class A — Listed equity & corporate bonds.
 *
 * Attribution factor = outstanding investment / EVIC (Enterprise Value
 *   Including Cash). When EVIC is unknown we fall back to outstanding × 10
 *   and tag DQ ≥ 4.
 *
 * Financed emissions = counterparty emissions × attribution factor.
 *   Preferred order: reported S1+S2 → sector-intensity × revenue proxy.
 */
export const listedEquity: PcafAssetCalculator = {
  id: 'pcaf_listed_equity',
  assetClass: 'listed_equity',
  name: 'Listed Equity & Corporate Bonds',
  description:
    'PCAF Standard A. Attribution factor = outstanding investment value / company EVIC. Use reported emissions where available; fall back to sector intensity × revenue proxy.',
  inputs: [
    { key: 'counterpartyName', label: 'Counterparty (issuer)', type: 'text', required: true },
    {
      key: 'counterpartySector',
      label: 'GICS sector',
      type: 'select',
      options: SECTOR_OPTIONS,
      required: true,
    },
    { key: 'outstandingAmount', label: 'Outstanding investment value', unit: 'USD', type: 'number', required: true },
    {
      key: 'evic',
      label: 'Counterparty EVIC',
      unit: 'USD',
      type: 'number',
      help: 'Enterprise Value Including Cash. Leave blank to estimate (lower data quality).',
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
  compute: computeListedEquity,
  methodologyUrl: PCAF_METHODOLOGY_URL,
}
