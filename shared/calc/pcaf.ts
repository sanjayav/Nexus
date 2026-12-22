/**
 * PCAF (Partnership for Carbon Accounting Financials) financed-emissions
 * math — the single implementation shared by the browser (live preview in
 * the asset calculator) and the server (POST /api/pcaf/calculate,
 * POST /api/pcaf/assets). Pure: no I/O, no DOM, no Node APIs.
 *
 * Methodology: PCAF Global GHG Accounting and Reporting Standard.
 * Each asset class returns the attribution factor, financed emissions per
 * scope, the PCAF data-quality score (1 = best, 5 = worst), a rationale and
 * warnings describing every estimate taken.
 *
 * Fallback factors (sector / building / residential / vehicle / country /
 * project intensities) are bounded illustrative averages, used only when the
 * counterparty's own figures are missing; results that rely on them carry a
 * data-quality score of 4–5 and a warning. Sources to refine them:
 * EXIOBASE 3.x / PCAF Annex 9 (sector, project), CRREM / DEFRA (buildings),
 * IEA + national grid mix (residential), DEFRA / EPA (vehicles), World Bank /
 * WRI Climate Watch (sovereign).
 */

export const PCAF_ASSET_CLASSES = [
  'listed_equity',
  'corporate_bond',
  'business_loan',
  'unlisted_equity',
  'project_finance',
  'commercial_real_estate',
  'mortgage',
  'motor_vehicle_loan',
  'sovereign_debt',
] as const

export type PcafAssetClass = (typeof PCAF_ASSET_CLASSES)[number]
export type PcafDataQuality = 1 | 2 | 3 | 4 | 5
export type PcafInputs = Record<string, unknown>

export interface PcafResult {
  attributionFactor: number
  financedScope1?: number
  financedScope2?: number
  financedScope3?: number
  financedTotal: number
  dataQualityScore: PcafDataQuality
  rationale: string
  warnings: string[]
}

export type PcafCompute = (inputs: PcafInputs) => PcafResult

export const PCAF_METHODOLOGY_URL =
  'https://carbonaccountingfinancials.com/files/downloads/PCAF-Global-GHG-Standard.pdf'

// ─── Helpers ─────────────────────────────────────────────────

export const toNum = (v: unknown, dflt = 0): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''))
  return Number.isFinite(n) ? n : dflt
}

export const toBool = (v: unknown): boolean => {
  if (typeof v === 'boolean') return v
  if (typeof v === 'string') return v === 'true' || v === '1' || v === 'yes'
  return false
}

/** Bounds the attribution factor to [0, 1.5]. PCAF expects ≤1; >1 happens
 *  when outstanding > total_value (rare, e.g. junior tranches) — capped to
 *  avoid runaway results, with a warning. */
export function safeAttribution(
  outstanding: number,
  totalValue: number,
): {
  attr: number
  warning?: string
} {
  if (!(totalValue > 0)) {
    return {
      attr: 0,
      warning: 'Total value missing or zero — attribution set to 0; provide enterprise value or property value',
    }
  }
  const raw = outstanding / totalValue
  if (raw > 1.5)
    return {
      attr: 1.5,
      warning: `Attribution factor ${raw.toFixed(2)} >1.5 capped to 1.5 — outstanding may exceed total value`,
    }
  if (raw < 0) return { attr: 0, warning: 'Attribution factor negative — outstanding/total_value must be ≥0' }
  return { attr: raw }
}

/** PCAF data-quality lookup for the emissions-based asset classes (listed
 *  equity, corporate bonds, business loans, unlisted equity, project finance). */
export function emissionsDataQuality(opts: {
  reportedEmissions: boolean
  verified: boolean
  valueKnown: boolean
}): PcafDataQuality {
  const { reportedEmissions, verified, valueKnown } = opts
  if (reportedEmissions && verified && valueKnown) return 1
  if (reportedEmissions && (verified || valueKnown)) return 2
  if (reportedEmissions) return 3
  if (valueKnown) return 4
  return 5
}

// ─── Fallback factors ────────────────────────────────────────

/** kgCO2e per USD revenue (Scope 1+2 of the counterparty, GICS sector). */
export const SECTOR_EMISSIONS_INTENSITY: Record<string, number> = {
  Energy: 1.8,
  Materials: 1.2,
  Industrials: 0.5,
  Utilities: 2.5,
  'Real Estate': 0.15,
  Financials: 0.05,
  IT: 0.04,
  Healthcare: 0.1,
  'Consumer Staples': 0.18,
  'Consumer Discretionary': 0.2,
  Communication: 0.06,
}

/** Commercial real estate building emissions intensity, kgCO2e / m² / year. */
export const COMMERCIAL_BUILDING_INTENSITY: Record<string, number> = {
  Office: 75,
  Retail: 110,
  Industrial: 140,
  Warehouse: 60,
  Hotel: 160,
  Healthcare: 220,
  Mixed: 95,
}

/** Residential emissions intensity by country, kgCO2e / m² / year (heating mix + grid). */
export const RESIDENTIAL_INTENSITY: Record<string, number> & { readonly GLOBAL: number } = {
  UK: 22,
  US: 35,
  EU: 18,
  IN: 12,
  CN: 28,
  GLOBAL: 25,
}

/** Annual vehicle emissions, tCO2e / vehicle / year (national fleet averages). */
export const VEHICLE_ANNUAL_EMISSIONS: Record<string, number> & { readonly unknown: number } = {
  car_petrol: 2.4,
  car_diesel: 2.6,
  car_hybrid: 1.5,
  car_ev: 0.5,
  motorcycle: 0.8,
  van: 3.2,
  truck: 9.0,
  unknown: 2.5,
}

/** Sovereign emissions per USD-million of GDP-PPP, tCO2e / USDm. */
export const COUNTRY_EMISSIONS_PER_GDP: Record<string, number> & { readonly GLOBAL: number } = {
  US: 280,
  UK: 175,
  EU: 195,
  CN: 480,
  IN: 410,
  JP: 240,
  DE: 175,
  FR: 145,
  AU: 320,
  CA: 305,
  GLOBAL: 290,
}

/** Project-finance intensity, kgCO2e per USD project value (ranking-grade). */
export const PROJECT_INTENSITY: Record<string, number> = {
  renewable_power: 0.01,
  fossil_power: 4.5,
  transmission: 0.02,
  transport_infrastructure: 0.15,
  oil_gas_upstream: 5.0,
  oil_gas_midstream: 2.5,
  mining: 1.8,
  industrial_plant: 1.2,
  other: 0.5,
}

export const SECTOR_OPTIONS = Object.keys(SECTOR_EMISSIONS_INTENSITY)
export const COUNTRY_OPTIONS = Object.keys(COUNTRY_EMISSIONS_PER_GDP)
export const RESIDENTIAL_COUNTRY_OPTIONS = Object.keys(RESIDENTIAL_INTENSITY)
export const VEHICLE_TYPE_OPTIONS = Object.keys(VEHICLE_ANNUAL_EMISSIONS)
export const COMMERCIAL_BUILDING_OPTIONS = Object.keys(COMMERCIAL_BUILDING_INTENSITY)
export const PROJECT_TYPE_OPTIONS = Object.keys(PROJECT_INTENSITY)

/**
 * Fallback when EVIC / enterprise value is not provided: outstanding × 10.
 * Keeps the attribution math defined; the result is tagged data-quality 4–5.
 */
export function estimateEnterpriseValueFromOutstanding(outstanding: number): number {
  if (!Number.isFinite(outstanding) || outstanding <= 0) return 1
  return outstanding * 10
}

/** Default split between scope 1 and scope 2 when only S1+S2 is reported. */
export const DEFAULT_SCOPE_SPLIT = { scope1: 0.7, scope2: 0.3 }

// ─── Asset classes ───────────────────────────────────────────

export function computeListedEquity(i: PcafInputs): PcafResult {
  const warnings: string[] = []
  const outstanding = toNum(i.outstandingAmount)
  const valueKnown = toNum(i.evic) > 0
  const evic = valueKnown ? toNum(i.evic) : estimateEnterpriseValueFromOutstanding(outstanding)
  if (!valueKnown) warnings.push('EVIC estimated — provide actual EVIC for higher data quality')

  const { attr, warning: attrWarn } = safeAttribution(outstanding, evic)
  if (attrWarn) warnings.push(attrWarn)

  const reported = toNum(i.reportedEmissions)
  const reportedS3 = toNum(i.reportedScope3)
  const verified = toBool(i.verifiedByThirdParty)
  const hasReported = reported > 0

  let financedS12 = 0
  let financedS3 = 0
  let rationale: string

  if (hasReported) {
    financedS12 = reported * attr
    financedS3 = reportedS3 * attr
    rationale = `Reported emissions × attribution factor (${attr.toFixed(4)})`
  } else {
    const sector = String(i.counterpartySector ?? '')
    const intensity = SECTOR_EMISSIONS_INTENSITY[sector] ?? 0.3
    // Revenue ≈ 0.6 × EVIC as a crude proxy (sector-agnostic placeholder).
    // Sector-agnostic ratio; PCAF Annex 9 revenue-to-EVIC ratios refine it per sector.
    const estimatedRevenue = evic * 0.6
    const estimatedEmissions = (estimatedRevenue * intensity) / 1000 // kg → tonnes
    financedS12 = estimatedEmissions * attr
    rationale = `Sector intensity (${intensity} kgCO2e/USD revenue, ${sector}) × est. revenue × attribution`
    warnings.push('Emissions estimated from sector intensity — replace with counterparty disclosure for DQ ≤3')
  }

  const dq = emissionsDataQuality({ reportedEmissions: hasReported, verified, valueKnown })

  return {
    attributionFactor: attr,
    financedScope1: financedS12 * DEFAULT_SCOPE_SPLIT.scope1,
    financedScope2: financedS12 * DEFAULT_SCOPE_SPLIT.scope2,
    financedScope3: financedS3,
    financedTotal: financedS12 + financedS3,
    dataQualityScore: dq,
    rationale,
    warnings,
  }
}

export function computeCorporateBond(i: PcafInputs): PcafResult {
  const warnings: string[] = []
  const outstanding = toNum(i.outstandingAmount)
  const valueKnown = toNum(i.evic) > 0
  const evic = valueKnown ? toNum(i.evic) : estimateEnterpriseValueFromOutstanding(outstanding)
  if (!valueKnown) warnings.push('EVIC estimated — supply issuer EVIC for higher data quality')

  const { attr, warning: attrWarn } = safeAttribution(outstanding, evic)
  if (attrWarn) warnings.push(attrWarn)

  const reported = toNum(i.reportedEmissions)
  const reportedS3 = toNum(i.reportedScope3)
  const verified = toBool(i.verifiedByThirdParty)
  const hasReported = reported > 0

  let financedS12 = 0
  let financedS3 = 0
  let rationale: string

  if (hasReported) {
    financedS12 = reported * attr
    financedS3 = reportedS3 * attr
    rationale = `Reported emissions × attribution factor (${attr.toFixed(4)})`
  } else {
    const sector = String(i.counterpartySector ?? '')
    const intensity = SECTOR_EMISSIONS_INTENSITY[sector] ?? 0.3
    const estimatedRevenue = evic * 0.6
    const estimatedEmissions = (estimatedRevenue * intensity) / 1000
    financedS12 = estimatedEmissions * attr
    rationale = `Sector intensity (${intensity} kgCO2e/USD revenue) × est. revenue × attribution`
    warnings.push('Emissions estimated from sector intensity — replace with issuer disclosure for DQ ≤3')
  }

  return {
    attributionFactor: attr,
    financedScope1: financedS12 * DEFAULT_SCOPE_SPLIT.scope1,
    financedScope2: financedS12 * DEFAULT_SCOPE_SPLIT.scope2,
    financedScope3: financedS3,
    financedTotal: financedS12 + financedS3,
    dataQualityScore: emissionsDataQuality({
      reportedEmissions: hasReported,
      verified,
      valueKnown,
    }),
    rationale,
    warnings,
  }
}

export function computeBusinessLoan(i: PcafInputs): PcafResult {
  const warnings: string[] = []
  const outstanding = toNum(i.outstandingAmount)
  const equity = toNum(i.borrowerEquity)
  const debt = toNum(i.borrowerDebt)
  const totalValue = equity + debt
  const valueKnown = totalValue > 0
  const denom = valueKnown ? totalValue : outstanding * 8
  if (!valueKnown)
    warnings.push(
      'Borrower equity + debt unknown — using loan × 8 proxy. Provide actual balance-sheet figures for DQ ≤3.',
    )

  const { attr, warning: attrWarn } = safeAttribution(outstanding, denom)
  if (attrWarn) warnings.push(attrWarn)

  const reported = toNum(i.reportedEmissions)
  const reportedS3 = toNum(i.reportedScope3)
  const verified = toBool(i.verifiedByThirdParty)
  const hasReported = reported > 0

  let financedS12 = 0
  let financedS3 = 0
  let rationale: string

  if (hasReported) {
    financedS12 = reported * attr
    financedS3 = reportedS3 * attr
    rationale = `Reported emissions × attribution factor (${attr.toFixed(4)})`
  } else {
    const sector = String(i.counterpartySector ?? '')
    const intensity = SECTOR_EMISSIONS_INTENSITY[sector] ?? 0.3
    // Revenue proxy: 0.8 × (equity + debt). Tighter than listed-equity ratio
    // since private-co. balance sheets are smaller than EVIC.
    const estimatedRevenue = denom * 0.8
    const estimatedEmissions = (estimatedRevenue * intensity) / 1000
    financedS12 = estimatedEmissions * attr
    rationale = `Sector intensity (${intensity} kgCO2e/USD, ${sector}) × revenue proxy × attribution`
    warnings.push('Emissions estimated from sector intensity — request borrower disclosure for DQ ≤3')
  }

  return {
    attributionFactor: attr,
    financedScope1: financedS12 * DEFAULT_SCOPE_SPLIT.scope1,
    financedScope2: financedS12 * DEFAULT_SCOPE_SPLIT.scope2,
    financedScope3: financedS3,
    financedTotal: financedS12 + financedS3,
    dataQualityScore: emissionsDataQuality({
      reportedEmissions: hasReported,
      verified,
      valueKnown,
    }),
    rationale,
    warnings,
  }
}

export function computeUnlistedEquity(i: PcafInputs): PcafResult {
  const warnings: string[] = []
  const outstanding = toNum(i.outstandingAmount)
  const equity = toNum(i.investeeEquity)
  const debt = toNum(i.investeeDebt)
  const totalValue = equity + debt
  const valueKnown = totalValue > 0
  const denom = valueKnown ? totalValue : outstanding * 8
  if (!valueKnown) warnings.push('Investee equity + debt unknown — using investment × 8 proxy')

  const { attr, warning: attrWarn } = safeAttribution(outstanding, denom)
  if (attrWarn) warnings.push(attrWarn)

  const reported = toNum(i.reportedEmissions)
  const reportedS3 = toNum(i.reportedScope3)
  const verified = toBool(i.verifiedByThirdParty)
  const hasReported = reported > 0

  let financedS12 = 0
  let financedS3 = 0
  let rationale: string

  if (hasReported) {
    financedS12 = reported * attr
    financedS3 = reportedS3 * attr
    rationale = `Reported emissions × attribution factor (${attr.toFixed(4)})`
  } else {
    const sector = String(i.counterpartySector ?? '')
    const intensity = SECTOR_EMISSIONS_INTENSITY[sector] ?? 0.3
    const estimatedRevenue = denom * 0.8
    const estimatedEmissions = (estimatedRevenue * intensity) / 1000
    financedS12 = estimatedEmissions * attr
    rationale = `Sector intensity (${intensity} kgCO2e/USD, ${sector}) × revenue proxy × attribution`
    warnings.push('Emissions estimated from sector intensity')
  }

  return {
    attributionFactor: attr,
    financedScope1: financedS12 * DEFAULT_SCOPE_SPLIT.scope1,
    financedScope2: financedS12 * DEFAULT_SCOPE_SPLIT.scope2,
    financedScope3: financedS3,
    financedTotal: financedS12 + financedS3,
    dataQualityScore: emissionsDataQuality({
      reportedEmissions: hasReported,
      verified,
      valueKnown,
    }),
    rationale,
    warnings,
  }
}

export function computeProjectFinance(i: PcafInputs): PcafResult {
  const warnings: string[] = []
  const outstanding = toNum(i.outstandingAmount)
  const equity = toNum(i.projectEquity)
  const debt = toNum(i.projectDebt)
  const total = equity + debt
  const valueKnown = total > 0
  const denom = valueKnown ? total : outstanding * 1.3 // project debt usually ~70% of capital stack
  if (!valueKnown) warnings.push('Project capital stack unknown — using loan × 1.3 proxy')

  const { attr, warning: attrWarn } = safeAttribution(outstanding, denom)
  if (attrWarn) warnings.push(attrWarn)

  const reported = toNum(i.reportedEmissions)
  const verified = toBool(i.verifiedByThirdParty)
  const hasReported = reported > 0

  let financedTotal = 0
  let rationale: string
  if (hasReported) {
    financedTotal = reported * attr
    rationale = `Project annual emissions × attribution factor (${attr.toFixed(4)})`
  } else {
    const projectType = String(i.projectType ?? 'other')
    const intensity = PROJECT_INTENSITY[projectType] ?? 0.5
    const estimatedEmissions = (denom * intensity) / 1000
    financedTotal = estimatedEmissions * attr
    rationale = `Project-type intensity (${intensity} kgCO2e/USD, ${projectType}) × project value × attribution`
    warnings.push('Project emissions estimated from project-type intensity')
  }

  return {
    attributionFactor: attr,
    financedScope1: financedTotal * DEFAULT_SCOPE_SPLIT.scope1,
    financedScope2: financedTotal * DEFAULT_SCOPE_SPLIT.scope2,
    financedTotal,
    dataQualityScore: emissionsDataQuality({
      reportedEmissions: hasReported,
      verified,
      valueKnown,
    }),
    rationale,
    warnings,
  }
}

export function computeCommercialRealEstate(i: PcafInputs): PcafResult {
  const warnings: string[] = []
  const outstanding = toNum(i.outstandingAmount)
  const propertyValue = toNum(i.propertyValue)
  const valueKnown = propertyValue > 0
  const denom = valueKnown ? propertyValue : outstanding * 1.4
  if (!valueKnown) warnings.push('Property value missing — using loan × 1.4 proxy (assumes ~70% LTV)')

  const { attr, warning: attrWarn } = safeAttribution(outstanding, denom)
  if (attrWarn) warnings.push(attrWarn)

  const measured = toNum(i.measuredAnnualEmissions)
  const verified = toBool(i.verifiedByThirdParty)
  const floorArea = toNum(i.floorAreaM2)
  const buildingType = String(i.buildingType ?? '')
  const intensity = COMMERCIAL_BUILDING_INTENSITY[buildingType] ?? 100

  let buildingEmissions = 0
  let rationale: string
  let dq: PcafDataQuality = 5

  if (measured > 0) {
    buildingEmissions = measured
    rationale = `Measured annual emissions × attribution factor (${attr.toFixed(4)})`
    dq = verified && valueKnown ? 1 : valueKnown || verified ? 2 : 3
  } else if (floorArea > 0) {
    buildingEmissions = (floorArea * intensity) / 1000 // kg → tonnes
    rationale = `Floor area ${floorArea} m² × ${intensity} kgCO2e/m² (${buildingType}) × attribution`
    dq = valueKnown ? 3 : 4
    warnings.push('Floor-area intensity estimate — provide measured energy data for DQ ≤2')
  } else {
    rationale = 'No measured emissions, no floor area — cannot compute building emissions'
    warnings.push('Provide measured emissions or floor area + building type')
    dq = 5
  }

  const financedTotal = buildingEmissions * attr

  return {
    attributionFactor: attr,
    financedScope1: financedTotal * 0.5,
    financedScope2: financedTotal * 0.5,
    financedTotal,
    dataQualityScore: dq,
    rationale,
    warnings,
  }
}

export function computeMortgage(i: PcafInputs): PcafResult {
  const warnings: string[] = []
  const outstanding = toNum(i.outstandingAmount)
  const propertyValue = toNum(i.propertyValue)
  const valueKnown = propertyValue > 0
  const denom = valueKnown ? propertyValue : outstanding * 1.25 // ~80% LTV typical
  if (!valueKnown) warnings.push('Property value missing — using loan × 1.25 proxy (~80% LTV)')

  const { attr, warning: attrWarn } = safeAttribution(outstanding, denom)
  if (attrWarn) warnings.push(attrWarn)

  const measured = toNum(i.measuredAnnualEmissions)
  const floorArea = toNum(i.floorAreaM2)
  const country = String(i.counterpartyCountry ?? 'GLOBAL')
  const intensity = RESIDENTIAL_INTENSITY[country] ?? RESIDENTIAL_INTENSITY.GLOBAL
  const verified = toBool(i.verifiedByThirdParty)

  let householdEmissions = 0
  let rationale: string
  let dq: PcafDataQuality = 5

  if (measured > 0) {
    householdEmissions = measured
    rationale = `Measured household emissions × attribution factor (${attr.toFixed(4)})`
    dq = verified && valueKnown ? 1 : valueKnown || verified ? 2 : 3
  } else if (floorArea > 0) {
    householdEmissions = (floorArea * intensity) / 1000 // kg → tonnes
    rationale = `Floor area ${floorArea} m² × ${intensity} kgCO2e/m² (${country}) × attribution`
    dq = valueKnown ? 4 : 5
    warnings.push('Household emissions estimated from country residential intensity')
  } else {
    // No floor area — use typical household size (100 m²) × intensity.
    const typicalFloorArea = 100
    householdEmissions = (typicalFloorArea * intensity) / 1000
    rationale = `Typical 100 m² × ${intensity} kgCO2e/m² (${country}) × attribution`
    dq = 5
    warnings.push('Floor area missing — using typical 100 m² household')
  }

  const financedTotal = householdEmissions * attr

  return {
    attributionFactor: attr,
    financedScope1: financedTotal * 0.6,
    financedScope2: financedTotal * 0.4,
    financedTotal,
    dataQualityScore: dq,
    rationale,
    warnings,
  }
}

export function computeMotorVehicleLoan(i: PcafInputs): PcafResult {
  const warnings: string[] = []
  const outstanding = toNum(i.outstandingAmount)
  const vehicleValue = toNum(i.vehicleValue)
  const valueKnown = vehicleValue > 0
  const denom = valueKnown ? vehicleValue : outstanding * 1.15
  if (!valueKnown) warnings.push('Vehicle value missing — using loan × 1.15 proxy')

  const { attr, warning: attrWarn } = safeAttribution(outstanding, denom)
  if (attrWarn) warnings.push(attrWarn)

  const measured = toNum(i.measuredAnnualEmissions)
  const annualKm = toNum(i.annualDistanceKm)
  const vehicleType = String(i.vehicleType ?? 'unknown')
  const fleetAnnualTons = VEHICLE_ANNUAL_EMISSIONS[vehicleType] ?? VEHICLE_ANNUAL_EMISSIONS.unknown
  const verified = toBool(i.verifiedByThirdParty)

  let annualEmissions = 0
  let rationale: string
  let dq: PcafDataQuality = 5

  if (measured > 0) {
    annualEmissions = measured
    rationale = `Measured annual emissions × attribution factor (${attr.toFixed(4)})`
    dq = verified && valueKnown ? 1 : valueKnown || verified ? 2 : 3
  } else if (annualKm > 0) {
    // Convert annual km × EF (kgCO2e/km) for the drivetrain → tonnes.
    const perKmKg: Record<string, number> & { readonly unknown: number } = {
      car_petrol: 0.171,
      car_diesel: 0.165,
      car_hybrid: 0.11,
      car_ev: 0.045,
      motorcycle: 0.103,
      van: 0.22,
      truck: 0.6,
      unknown: 0.17,
    }
    const ef = perKmKg[vehicleType] ?? perKmKg.unknown
    annualEmissions = (annualKm * ef) / 1000
    rationale = `${annualKm} km × ${ef} kgCO2e/km (${vehicleType}) × attribution`
    dq = valueKnown ? 3 : 4
  } else {
    annualEmissions = fleetAnnualTons
    rationale = `Fleet average ${fleetAnnualTons} tCO2e/year (${vehicleType}) × attribution`
    dq = valueKnown ? 4 : 5
    warnings.push('Annual distance unknown — using fleet average for drivetrain')
  }

  const financedTotal = annualEmissions * attr

  return {
    attributionFactor: attr,
    financedScope1: financedTotal, // tailpipe emissions sit in scope 1 of the user
    financedTotal,
    dataQualityScore: dq,
    rationale,
    warnings,
  }
}

export function computeSovereignDebt(i: PcafInputs): PcafResult {
  const warnings: string[] = []
  const outstanding = toNum(i.outstandingAmount)
  const gdpMillions = toNum(i.gdpPppMillions)
  const valueKnown = gdpMillions > 0
  const denomUsd = valueKnown ? gdpMillions * 1_000_000 : outstanding * 1_000_000
  if (!valueKnown)
    warnings.push('GDP-PPP missing — using outstanding as denominator (attribution will be ~1, expect low DQ)')

  const { attr, warning: attrWarn } = safeAttribution(outstanding, denomUsd)
  if (attrWarn) warnings.push(attrWarn)

  const country = String(i.counterpartyCountry ?? 'GLOBAL')
  const reportedMt = toNum(i.reportedCountryEmissionsMt)
  const verified = toBool(i.verifiedByThirdParty)

  let countryEmissionsTonnes = 0
  let rationale: string
  let dq: PcafDataQuality

  if (reportedMt > 0) {
    countryEmissionsTonnes = reportedMt * 1_000_000 // Mt → tonnes
    rationale = `Reported country emissions ${reportedMt} MtCO2e × attribution (${attr.toFixed(6)})`
    dq = verified && valueKnown ? 1 : valueKnown || verified ? 2 : 3
  } else {
    const perGdpRate = COUNTRY_EMISSIONS_PER_GDP[country] ?? COUNTRY_EMISSIONS_PER_GDP.GLOBAL
    // perGdpRate = tCO2e per USDm; multiply by GDP-millions to get tonnes
    countryEmissionsTonnes = perGdpRate * (valueKnown ? gdpMillions : 0)
    rationale = `Country EF ${perGdpRate} tCO2e/USDm (${country}) × GDP-PPP × attribution`
    dq = valueKnown ? 4 : 5
    warnings.push('Country emissions estimated from per-GDP intensity table — replace with NDC inventory data')
  }

  const financedTotal = countryEmissionsTonnes * attr

  return {
    attributionFactor: attr,
    // Country-level: we don't split sovereign emissions by scope.
    financedScope1: financedTotal,
    financedTotal,
    dataQualityScore: dq,
    rationale,
    warnings,
  }
}

export const PCAF_COMPUTE: Record<PcafAssetClass, PcafCompute> = {
  listed_equity: computeListedEquity,
  corporate_bond: computeCorporateBond,
  business_loan: computeBusinessLoan,
  unlisted_equity: computeUnlistedEquity,
  project_finance: computeProjectFinance,
  commercial_real_estate: computeCommercialRealEstate,
  mortgage: computeMortgage,
  motor_vehicle_loan: computeMotorVehicleLoan,
  sovereign_debt: computeSovereignDebt,
}

/** Input keys holding a negative number (money and emissions are never negative). */
export function negativePcafInputs(inputs: PcafInputs): string[] {
  return Object.entries(inputs)
    .filter(([, v]) => typeof v === 'number' && v < 0)
    .map(([k]) => k)
}

export function computePcaf(assetClass: PcafAssetClass, inputs: PcafInputs): PcafResult {
  return PCAF_COMPUTE[assetClass](inputs)
}
