import type { PcafAssetCalculator } from './index'
import { computeMortgage, RESIDENTIAL_COUNTRY_OPTIONS, PCAF_METHODOLOGY_URL } from '../../../shared/calc/pcaf'

/**
 * PCAF Asset Class E — Residential mortgages.
 *
 * Financed emissions = household primary energy emissions × (loan /
 *   property value). Household emissions = floor area × residential
 *   intensity (kgCO2e/m²/year) for the country.
 */
export const mortgage: PcafAssetCalculator = {
  id: 'pcaf_mortgage',
  assetClass: 'mortgage',
  name: 'Residential Mortgages',
  description:
    'PCAF Standard E. Financed emissions = (floor area × country residential intensity) × (loan / property value).',
  inputs: [
    { key: 'counterpartyName', label: 'Borrower / property reference', type: 'text', required: true },
    {
      key: 'counterpartyCountry',
      label: 'Country',
      type: 'select',
      options: RESIDENTIAL_COUNTRY_OPTIONS,
      required: true,
    },
    { key: 'outstandingAmount', label: 'Outstanding mortgage balance', unit: 'USD', type: 'number', required: true },
    { key: 'propertyValue', label: 'Property appraised value', unit: 'USD', type: 'number' },
    { key: 'floorAreaM2', label: 'Property floor area', unit: 'm²', type: 'number' },
    {
      key: 'measuredAnnualEmissions',
      label: 'Measured household emissions',
      unit: 'tCO2e',
      type: 'number',
      help: 'From utility bills if available (DQ ≤ 2).',
    },
    {
      key: 'verifiedByThirdParty',
      label: 'Energy / property data independently verified?',
      type: 'boolean',
      default: false,
    },
  ],
  compute: computeMortgage,
  methodologyUrl: PCAF_METHODOLOGY_URL,
}
