import type { PcafAssetCalculator } from './index'
import { computeUnlistedEquity, SECTOR_OPTIONS, PCAF_METHODOLOGY_URL } from '../../../shared/calc/pcaf'

/**
 * PCAF Asset Class B — Unlisted equity / private equity holdings.
 *
 * Attribution = investment value / (investee equity + debt). Same shape as
 * business loans; emissions sourcing waterfall is identical.
 */
export const unlistedEquity: PcafAssetCalculator = {
  id: 'pcaf_unlisted_equity',
  assetClass: 'unlisted_equity',
  name: 'Unlisted / Private Equity',
  description:
    'PCAF Standard B. Attribution = investment / (investee equity + debt). Use reported emissions where available; otherwise estimate from sector intensity.',
  inputs: [
    { key: 'counterpartyName', label: 'Investee', type: 'text', required: true },
    {
      key: 'counterpartySector',
      label: 'GICS sector',
      type: 'select',
      options: SECTOR_OPTIONS,
      required: true,
    },
    { key: 'outstandingAmount', label: 'Investment value', unit: 'USD', type: 'number', required: true },
    { key: 'investeeEquity', label: 'Investee equity', unit: 'USD', type: 'number' },
    { key: 'investeeDebt', label: 'Investee total debt', unit: 'USD', type: 'number' },
    { key: 'reportedEmissions', label: 'Reported S1+S2 emissions', unit: 'tCO2e', type: 'number' },
    { key: 'reportedScope3', label: 'Reported Scope 3 emissions', unit: 'tCO2e', type: 'number' },
    { key: 'verifiedByThirdParty', label: 'Emissions independently verified?', type: 'boolean', default: false },
  ],
  compute: computeUnlistedEquity,
  methodologyUrl: PCAF_METHODOLOGY_URL,
}
