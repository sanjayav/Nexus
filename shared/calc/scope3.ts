/**
 * Scope 3 calculation core shared by the browser calculators
 * (src/calculators/scope3) and the server endpoint (api/calculators/compute.ts).
 *
 * One implementation of the factor tables and the method arithmetic, so a
 * figure computed in the calculator UI and the same inputs posted to
 * /api/calculators/compute always agree. Pure: no I/O. Methods that need a
 * factor from the emission-factor library take a lookup function; the browser
 * passes one backed by /api/emission-factors, the server one backed by the
 * organisation's database.
 *
 * Spend-based factors are illustrative sector averages (kgCO2e per USD) until
 * USEEIO v2.0 / EXIOBASE is loaded; results that use them carry
 * ILLUSTRATIVE_NOTE so the figure is never mistaken for a library factor.
 */

export type Scope3Inputs = Record<string, string | number>

export interface Scope3EfQuery {
  scope: 1 | 2 | 3
  category?: string
  fuel_or_activity?: string
  region?: string
}

export interface Scope3EfRow {
  scope: 1 | 2 | 3
  category?: string
  fuel_or_activity?: string
  region?: string
  unit?: string
  co2e_per_unit: number
  source?: string
  source_version?: string
  notes?: string
}

export type Scope3EfLookup = (q: Scope3EfQuery) => Promise<Scope3EfRow>

export interface Scope3Result {
  co2e_tonnes: number
  ef_used?: Scope3EfRow | null
  breakdown?: Record<string, number | string>
  notes?: string
}

export type Scope3MethodFn = (inputs: Scope3Inputs, lookupEF: Scope3EfLookup) => Scope3Result | Promise<Scope3Result>

/** Number coercion with a default for blank / non-numeric input. */
export const toNum = (v: unknown, dflt = 0): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''))
  return Number.isFinite(n) ? n : dflt
}

// ─── Factor tables ────────────────────────────────────────────────────

/** Illustrative EEIO sector factors, kgCO2e per USD spend. */
export const EEIO_FACTORS: Record<string, number> = {
  agriculture: 0.62,
  mining: 0.95,
  utilities: 1.1,
  construction: 0.48,
  food_beverage: 0.55,
  textiles_apparel: 0.45,
  wood_paper: 0.62,
  chemicals: 0.88,
  pharmaceuticals: 0.34,
  plastics_rubber: 0.78,
  cement_concrete: 1.05,
  iron_steel: 1.2,
  nonferrous_metals: 0.95,
  fabricated_metal: 0.6,
  machinery: 0.42,
  electronics: 0.4,
  electrical_equipment: 0.45,
  motor_vehicles: 0.5,
  other_transport_equipment: 0.55,
  furniture: 0.55,
  wholesale_retail: 0.18,
  transport_warehousing: 0.85,
  information_telecom: 0.15,
  financial_services: 0.1,
  real_estate: 0.12,
  professional_services: 0.16,
  admin_support: 0.22,
  education_health: 0.18,
  arts_entertainment: 0.2,
  food_services: 0.38,
  other_services: 0.3,
}

export const EEIO_SECTOR_OPTIONS = Object.keys(EEIO_FACTORS)
export const REGION_OPTIONS = ['GLOBAL', 'UK', 'US', 'EU', 'APAC']

export const ILLUSTRATIVE_NOTE = 'Illustrative spend-based factor; replace with USEEIO v2.0 / EXIOBASE for production.'

/** Business travel, kgCO2e per passenger-km (DEFRA-style). */
export const TRAVEL_EF: Record<string, number> = {
  flight_short_haul: 0.158, // < 3700 km
  flight_medium_haul: 0.13,
  flight_long_haul: 0.149,
  rail_intercity: 0.035,
  rail_metro: 0.029,
  car_petrol: 0.171,
  car_diesel: 0.165,
  car_hybrid: 0.11,
  car_ev: 0.045,
  bus_coach: 0.027,
  taxi: 0.149,
}

/** Hotel stays, kgCO2e per room-night (illustrative regional averages). */
export const HOTEL_EF: Record<string, number> = {
  GLOBAL: 22,
  UK: 25,
  US: 30,
  EU: 18,
  APAC: 28,
}

/** Business-travel spend, kgCO2e per USD. */
export const TRAVEL_SPEND_FACTOR = 0.42

/** Employee commuting, kgCO2e per passenger-km. */
export const COMMUTE_EF: Record<string, number> = {
  car_petrol: 0.171,
  car_diesel: 0.165,
  car_hybrid: 0.11,
  car_ev: 0.045,
  motorcycle: 0.103,
  bus: 0.103,
  rail: 0.035,
  metro: 0.029,
  bicycle: 0,
  walk: 0,
  work_from_home: 0, // counted separately if needed
}

/** Purchased-goods materials offered for the average-data method. */
export const CAT01_MATERIALS = ['steel', 'aluminium', 'plastic', 'paper', 'glass', 'cement', 'other']

const DEFAULT_TRAVEL_EF = 0.15
const DEFAULT_EEIO_FACTOR = 0.5
const DEFAULT_HOTEL_EF = 22
const DEFAULT_WORKDAYS = 220

// ─── Methods ──────────────────────────────────────────────────────────

/** Category 1 — Purchased goods & services. */
export const cat01Methods = {
  supplier_specific: (inputs: Scope3Inputs): Scope3Result => ({
    co2e_tonnes: toNum(inputs.supplier_emissions),
  }),
  activity_based: async (inputs: Scope3Inputs, lookupEF: Scope3EfLookup): Promise<Scope3Result> => {
    const ef = await lookupEF({
      scope: 3,
      category: 'Cat 1 - Purchased goods',
      fuel_or_activity: String(inputs.material),
      region: String(inputs.region ?? 'GLOBAL'),
    })
    // EF stored as kgCO2e per kg; quantity in tonnes → (t × 1000 kg × kg/kg) / 1000 = t.
    return { co2e_tonnes: toNum(inputs.quantity) * ef.co2e_per_unit, ef_used: ef }
  },
  spend_based: (inputs: Scope3Inputs): Scope3Result => {
    const factor = EEIO_FACTORS[String(inputs.sector)] ?? DEFAULT_EEIO_FACTOR
    return {
      co2e_tonnes: (toNum(inputs.spend) * factor) / 1000,
      breakdown: { factor_kgCO2e_per_USD: factor },
      notes: ILLUSTRATIVE_NOTE,
    }
  },
} satisfies Record<string, Scope3MethodFn>

/** Category 6 — Business travel. */
export const cat06Methods = {
  distance_based: (inputs: Scope3Inputs): Scope3Result => {
    const ef = TRAVEL_EF[String(inputs.mode)] ?? DEFAULT_TRAVEL_EF
    return {
      co2e_tonnes: (toNum(inputs.pax_km) * ef) / 1000,
      breakdown: { ef_kgCO2e_per_pkm: ef },
      notes: 'DEFRA 2024-style passenger-km factors.',
    }
  },
  hotel_nights: (inputs: Scope3Inputs): Scope3Result => {
    const ef = HOTEL_EF[String(inputs.region ?? 'GLOBAL')] ?? DEFAULT_HOTEL_EF
    return {
      co2e_tonnes: (toNum(inputs.nights) * ef) / 1000,
      breakdown: { ef_kgCO2e_per_night: ef },
    }
  },
  spend_based: (inputs: Scope3Inputs): Scope3Result => ({
    co2e_tonnes: (toNum(inputs.spend) * TRAVEL_SPEND_FACTOR) / 1000,
    breakdown: { factor_kgCO2e_per_USD: TRAVEL_SPEND_FACTOR },
    notes: ILLUSTRATIVE_NOTE,
  }),
} satisfies Record<string, Scope3MethodFn>

/** Category 7 — Employee commuting. */
export const cat07Methods = {
  distance_based: (inputs: Scope3Inputs): Scope3Result => {
    const ef = COMMUTE_EF[String(inputs.mode)] ?? DEFAULT_TRAVEL_EF
    // Two trips per working day.
    const pkm = toNum(inputs.avg_one_way_km) * 2 * toNum(inputs.fte) * toNum(inputs.workdays, DEFAULT_WORKDAYS)
    return {
      co2e_tonnes: (pkm * ef) / 1000,
      breakdown: { passenger_km: pkm, ef_kgCO2e_per_pkm: ef },
      notes: 'DEFRA-style commute factors.',
    }
  },
  survey_avg: (inputs: Scope3Inputs): Scope3Result => ({
    co2e_tonnes: (toNum(inputs.fte) * toNum(inputs.avg_ef_per_fte)) / 1000,
    notes: 'Survey-based: derive avg EF from a representative sample of staff commute patterns.',
  }),
} satisfies Record<string, Scope3MethodFn>

/** Calculators whose methods live here, by calculator id. */
export const SCOPE3_SHARED_METHODS: Readonly<Record<string, Readonly<Record<string, Scope3MethodFn>>>> = {
  scope3_cat01: cat01Methods,
  scope3_cat06: cat06Methods,
  scope3_cat07: cat07Methods,
}

/** The shared method for (calculator, method), or undefined when there is none. */
export function findScope3Method(calculatorId: string, methodId: string): Scope3MethodFn | undefined {
  const methods = Object.prototype.hasOwnProperty.call(SCOPE3_SHARED_METHODS, calculatorId)
    ? SCOPE3_SHARED_METHODS[calculatorId]
    : undefined
  if (!methods || !Object.prototype.hasOwnProperty.call(methods, methodId)) return undefined
  return methods[methodId]
}
