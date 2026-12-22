import type { PcafAssetCalculator } from './index'
import { computeBusinessLoan, SECTOR_OPTIONS, PCAF_METHODOLOGY_URL } from '../../../shared/calc/pcaf'

/**
 * PCAF Asset Class B — Business loans to non-listed companies.
 *
 * Attribution = outstanding loan / (borrower equity + total debt).
 * When borrower equity / debt are unknown we fall back to outstanding × 8
 * (loan-to-EV proxy) and tag DQ ≥ 4.
 */
export const businessLoan: PcafAssetCalculator = {
  id: 'pcaf_business_loan',
  assetClass: 'business_loan',
  name: 'Business Loans',
  description:
    'PCAF Standard B. Attribution = outstanding loan / (borrower equity + debt). Use reported emissions where available; otherwise estimate from sector intensity × revenue.',
  inputs: [
    { key: 'counterpartyName', label: 'Borrower', type: 'text', required: true },
    {
      key: 'counterpartySector',
      label: 'GICS sector',
      type: 'select',
      options: SECTOR_OPTIONS,
      required: true,
    },
    { key: 'outstandingAmount', label: 'Outstanding loan amount', unit: 'USD', type: 'number', required: true },
    { key: 'borrowerEquity', label: 'Borrower equity', unit: 'USD', type: 'number' },
    { key: 'borrowerDebt', label: 'Borrower total debt', unit: 'USD', type: 'number' },
    { key: 'reportedEmissions', label: 'Reported S1+S2 emissions', unit: 'tCO2e', type: 'number' },
    { key: 'reportedScope3', label: 'Reported Scope 3 emissions', unit: 'tCO2e', type: 'number' },
    {
      key: 'verifiedByThirdParty',
      label: 'Emissions independently verified?',
      type: 'boolean',
      default: false,
    },
  ],
  compute: computeBusinessLoan,
  methodologyUrl: PCAF_METHODOLOGY_URL,
}
