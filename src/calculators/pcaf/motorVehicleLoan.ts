import type { PcafAssetCalculator } from './index'
import { computeMotorVehicleLoan, VEHICLE_TYPE_OPTIONS, PCAF_METHODOLOGY_URL } from '../../../shared/calc/pcaf'

/**
 * PCAF Asset Class F — Motor vehicle loans.
 *
 * Financed emissions = annual vehicle emissions × (loan / vehicle value).
 * Annual vehicle emissions come from either (a) odometer × vehicle EF/km,
 * (b) reported per-vehicle annual tCO2e, or (c) fleet average for the
 * drivetrain.
 */
export const motorVehicleLoan: PcafAssetCalculator = {
  id: 'pcaf_motor_vehicle_loan',
  assetClass: 'motor_vehicle_loan',
  name: 'Motor Vehicle Loans',
  description:
    'PCAF Standard F. Financed emissions = annual vehicle emissions × (loan / vehicle value). Prefer measured odometer × EF, fall back to fleet averages.',
  inputs: [
    { key: 'counterpartyName', label: 'Borrower / vehicle ID', type: 'text', required: true },
    {
      key: 'vehicleType',
      label: 'Vehicle type / drivetrain',
      type: 'select',
      options: VEHICLE_TYPE_OPTIONS,
      required: true,
    },
    { key: 'outstandingAmount', label: 'Loan outstanding', unit: 'USD', type: 'number', required: true },
    { key: 'vehicleValue', label: 'Vehicle value', unit: 'USD', type: 'number' },
    {
      key: 'measuredAnnualEmissions',
      label: 'Measured annual emissions',
      unit: 'tCO2e',
      type: 'number',
      help: 'From odometer × vehicle-specific EF (DQ ≤ 2).',
    },
    {
      key: 'annualDistanceKm',
      label: 'Annual distance driven',
      unit: 'km',
      type: 'number',
      help: 'Used to compute emissions when measured value not available.',
    },
    {
      key: 'verifiedByThirdParty',
      label: 'Odometer / EF independently verified?',
      type: 'boolean',
      default: false,
    },
  ],
  compute: computeMotorVehicleLoan,
  methodologyUrl: PCAF_METHODOLOGY_URL,
}
