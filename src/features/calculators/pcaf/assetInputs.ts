import type { PcafAssetCalculator, PcafResult } from '../../../calculators/pcaf'
import type { PcafAssetClass, PcafCreateAssetBody } from '../api'

/** Form state: text inputs as strings, yes/no inputs as booleans. */
export type AssetInputs = Record<string, string | boolean>

const STORAGE_KEY = (id: string) => `aeiforo_pcaf_inputs_${id}`

/** Inputs survive a reload (kept per calculator in localStorage). */
export function loadInputs(calculator: PcafAssetCalculator): AssetInputs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY(calculator.id))
    if (raw) return JSON.parse(raw) as AssetInputs
  } catch {
    /* unreadable or blocked storage: start from defaults */
  }
  return seedDefaults(calculator)
}

export function storeInputs(calculatorId: string, inputs: AssetInputs): void {
  try {
    localStorage.setItem(STORAGE_KEY(calculatorId), JSON.stringify(inputs))
  } catch {
    /* storage full or blocked: inputs stay in memory */
  }
}

export function clearInputs(calculatorId: string): void {
  try {
    localStorage.removeItem(STORAGE_KEY(calculatorId))
  } catch {
    /* storage blocked */
  }
}

export function seedDefaults(calculator: PcafAssetCalculator): AssetInputs {
  const out: AssetInputs = {}
  for (const f of calculator.inputs) {
    if (f.default !== undefined) out[f.key] = typeof f.default === 'boolean' ? f.default : String(f.default)
    else out[f.key] = f.type === 'boolean' ? false : ''
  }
  return out
}

/** Typed values for compute(): numbers where the text is numeric, blanks dropped (`keepBlank` → undefined). */
export function toTyped(inputs: AssetInputs, keepBlank: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(inputs)) {
    if (typeof v === 'boolean') out[k] = v
    else if (v === '') {
      if (keepBlank) out[k] = undefined
    } else {
      const n = Number(v)
      out[k] = Number.isFinite(n) && /^-?\d/.test(v) ? n : v
    }
  }
  return out
}

/** Live client-side result; incomplete inputs read as "awaiting inputs". */
export function computeLocally(calculator: PcafAssetCalculator, inputs: AssetInputs): PcafResult {
  try {
    return calculator.compute(toTyped(inputs, true))
  } catch {
    return { attributionFactor: 0, financedTotal: 0, dataQualityScore: 5, rationale: 'Awaiting inputs', warnings: [] }
  }
}

function textOf(inputs: AssetInputs, k: string): string {
  const v = inputs[k]
  return typeof v === 'string' ? v : ''
}

function numberOf(inputs: AssetInputs, k: string): number | undefined {
  const v = inputs[k]
  if (typeof v !== 'string' || v === '') return undefined
  const n = Number(v)
  return Number.isFinite(n) ? n : undefined
}

function totalValue(inputs: AssetInputs, ac: PcafAssetClass): number | undefined {
  const sum = (a: string, b: string) => (numberOf(inputs, a) ?? 0) + (numberOf(inputs, b) ?? 0) || undefined
  switch (ac) {
    case 'listed_equity':
    case 'corporate_bond':
      return numberOf(inputs, 'evic')
    case 'business_loan':
      return sum('borrowerEquity', 'borrowerDebt')
    case 'unlisted_equity':
      return sum('investeeEquity', 'investeeDebt')
    case 'project_finance':
      return sum('projectEquity', 'projectDebt')
    case 'commercial_real_estate':
    case 'mortgage':
      return numberOf(inputs, 'propertyValue')
    case 'motor_vehicle_loan':
      return numberOf(inputs, 'vehicleValue')
    case 'sovereign_debt': {
      const gdp = numberOf(inputs, 'gdpPppMillions')
      return gdp != null ? gdp * 1_000_000 : undefined
    }
  }
}

const TOTAL_VALUE_BASIS: Record<PcafAssetClass, string> = {
  listed_equity: 'EVIC',
  corporate_bond: 'EVIC',
  business_loan: 'EquityPlusDebt',
  unlisted_equity: 'EquityPlusDebt',
  project_finance: 'ProjectCapitalStack',
  commercial_real_estate: 'AppraisedValue',
  mortgage: 'AppraisedValue',
  motor_vehicle_loan: 'VehicleValue',
  sovereign_debt: 'GDP_PPP',
}

/** Field errors before a save: a counterparty and a positive outstanding amount. */
export function validateAsset(inputs: AssetInputs): { counterpartyName?: 'required'; outstandingAmount?: 'positive' } {
  const errs: { counterpartyName?: 'required'; outstandingAmount?: 'positive' } = {}
  if (!textOf(inputs, 'counterpartyName').trim()) errs.counterpartyName = 'required'
  if (!((numberOf(inputs, 'outstandingAmount') ?? 0) > 0)) errs.outstandingAmount = 'positive'
  return errs
}

/** The persisted asset row for the calculator's inputs and result. */
export function toAssetBody(
  inputs: AssetInputs,
  ac: PcafAssetClass,
  result: PcafResult,
  reportingYear: number,
): PcafCreateAssetBody {
  const reported =
    (numberOf(inputs, 'reportedEmissions') ?? 0) > 0 ||
    (numberOf(inputs, 'measuredAnnualEmissions') ?? 0) > 0 ||
    (numberOf(inputs, 'reportedCountryEmissionsMt') ?? 0) > 0
  const text = (k: string) => textOf(inputs, k) || undefined
  return {
    reportingYear,
    assetClass: ac,
    counterpartyName: textOf(inputs, 'counterpartyName').trim(),
    counterpartySector: text('counterpartySector'),
    counterpartyCountry: text('counterpartyCountry'),
    outstandingAmount: numberOf(inputs, 'outstandingAmount') ?? 0,
    totalValue: totalValue(inputs, ac),
    totalValueBasis: TOTAL_VALUE_BASIS[ac],
    attributionFactor: result.attributionFactor,
    reportedEmissionsScope1: numberOf(inputs, 'reportedEmissionsScope1') || undefined,
    reportedEmissionsScope2: numberOf(inputs, 'reportedEmissionsScope2') || undefined,
    reportedEmissionsScope3: numberOf(inputs, 'reportedScope3') || undefined,
    emissionsBasis: reported ? 'reported' : 'economic_estimate',
    financedEmissionsScope1: result.financedScope1,
    financedEmissionsScope2: result.financedScope2,
    financedEmissionsScope3: result.financedScope3,
    financedEmissionsTotal: result.financedTotal,
    dataQualityScore: result.dataQualityScore,
    dataQualityRationale: result.rationale,
  }
}
