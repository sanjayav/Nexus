import type { TFunction } from 'i18next'
import type { PcafAssetCalculator } from '../../../calculators/pcaf'

// ─── Display-time localisation helpers ──────────────────────
// Calculator descriptors and compute() output stay in English (they are
// persisted / asserted in tests). These helpers translate them at render
// time only, falling back to the original English text.

/** Display description for a calculator (falls back to the descriptor's English). */
export function pcafCalculatorDescription(t: TFunction, c: PcafAssetCalculator): string {
  return t(`pcaf.assetClasses.${c.assetClass}.description`, { defaultValue: c.description })
}

type OptGroup = 'counterpartySector' | 'buildingType' | 'counterpartyCountry' | 'vehicleType' | 'projectType'

/** Exact-match warnings / rationale strings emitted by the calculators. */
const STATIC_MESSAGES: Record<string, string> = {
  'EVIC estimated — supply issuer EVIC for higher data quality': 'warnings.evicEstimatedIssuer',
  'EVIC estimated — provide actual EVIC for higher data quality': 'warnings.evicEstimated',
  'Emissions estimated from sector intensity — replace with issuer disclosure for DQ ≤3': 'warnings.sectorIssuer',
  'Emissions estimated from sector intensity — request borrower disclosure for DQ ≤3': 'warnings.sectorBorrower',
  'Emissions estimated from sector intensity — replace with counterparty disclosure for DQ ≤3':
    'warnings.sectorCounterparty',
  'Emissions estimated from sector intensity': 'warnings.sectorEstimate',
  'Borrower equity + debt unknown — using loan × 8 proxy. Provide actual balance-sheet figures for DQ ≤3.':
    'warnings.borrowerValueUnknown',
  'Investee equity + debt unknown — using investment × 8 proxy': 'warnings.investeeValueUnknown',
  'Property value missing — using loan × 1.4 proxy (assumes ~70% LTV)': 'warnings.creValueMissing',
  'Floor-area intensity estimate — provide measured energy data for DQ ≤2': 'warnings.creFloorArea',
  'Provide measured emissions or floor area + building type': 'warnings.creNoData',
  'Total value missing or zero — attribution set to 0; provide enterprise value or property value':
    'warnings.totalValueMissing',
  'Attribution factor negative — outstanding/total_value must be ≥0': 'warnings.attrNegative',
  'Vehicle value missing — using loan × 1.15 proxy': 'warnings.vehicleValueMissing',
  'Annual distance unknown — using fleet average for drivetrain': 'warnings.distanceUnknown',
  'Project capital stack unknown — using loan × 1.3 proxy': 'warnings.projectStackUnknown',
  'Project emissions estimated from project-type intensity': 'warnings.projectTypeEstimate',
  'Property value missing — using loan × 1.25 proxy (~80% LTV)': 'warnings.mortgageValueMissing',
  'Household emissions estimated from country residential intensity': 'warnings.householdEstimate',
  'Floor area missing — using typical 100 m² household': 'warnings.floorAreaMissing',
  'GDP-PPP missing — using outstanding as denominator (attribution will be ~1, expect low DQ)': 'warnings.gdpMissing',
  'Country emissions estimated from per-GDP intensity table — replace with NDC inventory data':
    'warnings.countryEstimate',
  'No measured emissions, no floor area — cannot compute building emissions': 'rationale.noData',
  'Awaiting inputs': 'rationale.awaitingInputs',
}

/** Patterned messages: regex → key + named params (optionally option-translated). */
const PATTERN_MESSAGES: Array<{
  re: RegExp
  key: string
  params: string[]
  optionParams?: Partial<Record<string, OptGroup[]>>
}> = [
  {
    re: /^Attribution factor (\S+) >1\.5 capped to 1\.5 — outstanding may exceed total value$/,
    key: 'warnings.attrCapped',
    params: ['value'],
  },
  { re: /^Reported emissions × attribution factor \((.+)\)$/, key: 'rationale.reported', params: ['attr'] },
  {
    re: /^Measured annual emissions × attribution factor \((.+)\)$/,
    key: 'rationale.measuredAnnual',
    params: ['attr'],
  },
  {
    re: /^Measured household emissions × attribution factor \((.+)\)$/,
    key: 'rationale.measuredHousehold',
    params: ['attr'],
  },
  { re: /^Project annual emissions × attribution factor \((.+)\)$/, key: 'rationale.projectAnnual', params: ['attr'] },
  {
    re: /^Sector intensity \((\S+) kgCO2e\/USD revenue, (.*)\) × est\. revenue × attribution$/,
    key: 'rationale.sectorEstRevenue',
    params: ['intensity', 'sector'],
    optionParams: { sector: ['counterpartySector'] },
  },
  {
    re: /^Sector intensity \((\S+) kgCO2e\/USD revenue\) × est\. revenue × attribution$/,
    key: 'rationale.sectorEstRevenueNoSector',
    params: ['intensity'],
  },
  {
    re: /^Sector intensity \((\S+) kgCO2e\/USD, (.*)\) × revenue proxy × attribution$/,
    key: 'rationale.sectorRevenueProxy',
    params: ['intensity', 'sector'],
    optionParams: { sector: ['counterpartySector'] },
  },
  {
    re: /^Floor area (\S+) m² × (\S+) kgCO2e\/m² \((.*)\) × attribution$/,
    key: 'rationale.floorArea',
    params: ['area', 'intensity', 'type'],
    optionParams: { type: ['buildingType', 'counterpartyCountry'] },
  },
  {
    re: /^Typical 100 m² × (\S+) kgCO2e\/m² \((.*)\) × attribution$/,
    key: 'rationale.typicalHousehold',
    params: ['intensity', 'type'],
    optionParams: { type: ['counterpartyCountry'] },
  },
  {
    re: /^(\S+) km × (\S+) kgCO2e\/km \((.*)\) × attribution$/,
    key: 'rationale.distance',
    params: ['km', 'ef', 'type'],
    optionParams: { type: ['vehicleType'] },
  },
  {
    re: /^Fleet average (\S+) tCO2e\/year \((.*)\) × attribution$/,
    key: 'rationale.fleetAverage',
    params: ['tons', 'type'],
    optionParams: { type: ['vehicleType'] },
  },
  {
    re: /^Project-type intensity \((\S+) kgCO2e\/USD, (.*)\) × project value × attribution$/,
    key: 'rationale.projectType',
    params: ['intensity', 'type'],
    optionParams: { type: ['projectType'] },
  },
  {
    re: /^Reported country emissions (\S+) MtCO2e × attribution \((.+)\)$/,
    key: 'rationale.reportedCountry',
    params: ['mt', 'attr'],
  },
  {
    re: /^Country EF (\S+) tCO2e\/USDm \((.*)\) × GDP-PPP × attribution$/,
    key: 'rationale.countryEf',
    params: ['rate', 'type'],
    optionParams: { type: ['counterpartyCountry'] },
  },
]

/**
 * Translate a calculator warning / rationale string for display. Unknown
 * messages (e.g. server errors) are returned unchanged.
 */
export function localisePcafMessage(t: TFunction, msg: string): string {
  if (!msg) return msg
  const staticKey = STATIC_MESSAGES[msg]
  if (staticKey) return t(`pcaf.${staticKey}`, { defaultValue: msg })
  for (const p of PATTERN_MESSAGES) {
    const m = p.re.exec(msg)
    if (!m) continue
    const values: Record<string, string> = {}
    p.params.forEach((name, idx) => {
      const raw = m[idx + 1] ?? ''
      const groups = p.optionParams?.[name]
      let out = raw
      if (groups && raw) {
        for (const g of groups) {
          const key = `pcaf.options.${g}.${raw}`
          const tr = t(key)
          if (tr && tr !== key) {
            out = tr
            break
          }
        }
      }
      values[name] = out
    })
    return t(`pcaf.${p.key}`, { ...values, defaultValue: msg })
  }
  return msg
}
