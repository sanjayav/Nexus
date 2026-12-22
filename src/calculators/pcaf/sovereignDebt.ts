import type { PcafAssetCalculator } from './index'
import { computeSovereignDebt, COUNTRY_OPTIONS, PCAF_METHODOLOGY_URL } from '../../../shared/calc/pcaf'

/**
 * PCAF Asset Class G — Sovereign debt.
 *
 * Financed emissions = country annual emissions × (investment / GDP-PPP).
 * Country-level emissions intensity is sourced from World Bank Climate
 * Watch (here: illustrative table).
 */
export const sovereignDebt: PcafAssetCalculator = {
  id: 'pcaf_sovereign_debt',
  assetClass: 'sovereign_debt',
  name: 'Sovereign Debt',
  description: 'PCAF Standard G. Financed emissions = country emissions × (investment / country GDP-PPP).',
  inputs: [
    { key: 'counterpartyName', label: 'Issuer (country)', type: 'text', required: true },
    {
      key: 'counterpartyCountry',
      label: 'Country code',
      type: 'select',
      options: COUNTRY_OPTIONS,
      required: true,
    },
    { key: 'outstandingAmount', label: 'Investment value', unit: 'USD', type: 'number', required: true },
    {
      key: 'gdpPppMillions',
      label: 'Country GDP-PPP',
      unit: 'USDm',
      type: 'number',
      help: 'GDP in PPP terms (USD millions). Used as the denominator.',
    },
    {
      key: 'reportedCountryEmissionsMt',
      label: 'Country annual emissions',
      unit: 'MtCO2e',
      type: 'number',
      help: 'From NDC inventory if available; else uses country-emissions-per-GDP table.',
    },
    {
      key: 'verifiedByThirdParty',
      label: 'Country emissions from official inventory?',
      type: 'boolean',
      default: false,
    },
  ],
  compute: computeSovereignDebt,
  methodologyUrl: PCAF_METHODOLOGY_URL,
}
