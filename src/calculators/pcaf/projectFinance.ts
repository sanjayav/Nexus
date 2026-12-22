import type { PcafAssetCalculator } from './index'
import { computeProjectFinance, PROJECT_TYPE_OPTIONS, PCAF_METHODOLOGY_URL } from '../../../shared/calc/pcaf'

/**
 * PCAF Asset Class C — Project finance.
 *
 * Attribution = loan / (project equity + project debt). Project-level
 * emissions (annual operating CO2e) are typically modelled at financial
 * close and revised at COD; if absent we fall back to a coarse intensity
 * estimate.
 */
export const projectFinance: PcafAssetCalculator = {
  id: 'pcaf_project_finance',
  assetClass: 'project_finance',
  name: 'Project Finance',
  description:
    'PCAF Standard C. Attribution = loan amount / (project equity + project debt). Uses project-level annual emissions where available.',
  inputs: [
    { key: 'counterpartyName', label: 'Project name', type: 'text', required: true },
    {
      key: 'projectType',
      label: 'Project type',
      type: 'select',
      options: PROJECT_TYPE_OPTIONS,
      required: true,
    },
    { key: 'outstandingAmount', label: 'Loan amount outstanding', unit: 'USD', type: 'number', required: true },
    { key: 'projectEquity', label: 'Project equity', unit: 'USD', type: 'number' },
    { key: 'projectDebt', label: 'Project total debt', unit: 'USD', type: 'number' },
    { key: 'reportedEmissions', label: 'Project annual emissions', unit: 'tCO2e', type: 'number' },
    {
      key: 'verifiedByThirdParty',
      label: 'Emissions independently verified?',
      type: 'boolean',
      default: false,
    },
  ],
  compute: computeProjectFinance,
  methodologyUrl: PCAF_METHODOLOGY_URL,
}
