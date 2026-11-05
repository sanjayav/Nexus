/**
 * Global emission-factor library (org_id IS NULL) — DEFRA 2024, EPA 2024,
 * IPCC 2006 / AR5 (incl. refrigerant GWP-100 factors), IEA 2024, IMO, plus the
 * mainland China factors (MEE grid, GB/T 32150 fuels) from api/_efCnFactors.ts.
 * Values are commonly published; see each row's `source` for attribution.
 *
 * Insert-only (ON CONFLICT DO NOTHING against uq_emission_factors_global):
 * re-running never overwrites a factor an operator corrected in production.
 * Tenant-specific factors (org_id = tenant) are never touched here.
 */
import type { Sql } from '../../../api/_db.js'
import { seedCnEmissionFactors } from '../../../api/_efCnFactors.js'

export type EFRow = [
  scope: 1 | 2 | 3,
  category: string,
  subcategory: string | null,
  fuel_or_activity: string,
  region: string,
  unit: string,
  co2e_per_unit: number,
  co2_per_unit: number | null,
  ch4_per_unit: number | null,
  n2o_per_unit: number | null,
  source: string,
  source_version: string | null,
  valid_from: string,
  notes: string | null,
]
export const GLOBAL_EMISSION_FACTORS: EFRow[] = [
  // ── Scope 1 stationary combustion (kgCO2e per GJ HHV — IPCC 2006 Vol 2 Ch 1 Table 1.4) ──
  [1, 'stationary_combustion', 'gaseous_fuel', 'Natural gas',     'GLOBAL', 'kgCO2e/GJ', 56.10, 56.10, 0.001, 0.0001, 'IPCC 2006 Vol 2 Ch 1', '2006', '2006-01-01', 'Default factor for natural gas (HHV basis)'],
  [1, 'stationary_combustion', 'liquid_fuel',  'Diesel oil',      'GLOBAL', 'kgCO2e/GJ', 74.10, 74.10, 0.003, 0.0006, 'IPCC 2006 Vol 2 Ch 1', '2006', '2006-01-01', null],
  [1, 'stationary_combustion', 'liquid_fuel',  'Residual fuel oil','GLOBAL','kgCO2e/GJ', 77.40, 77.40, 0.003, 0.0006, 'IPCC 2006 Vol 2 Ch 1', '2006', '2006-01-01', null],
  [1, 'stationary_combustion', 'liquid_fuel',  'LPG',             'GLOBAL', 'kgCO2e/GJ', 63.10, 63.10, 0.001, 0.0001, 'IPCC 2006 Vol 2 Ch 1', '2006', '2006-01-01', null],
  [1, 'stationary_combustion', 'solid_fuel',   'Bituminous coal', 'GLOBAL', 'kgCO2e/GJ', 94.60, 94.60, 0.001, 0.0015, 'IPCC 2006 Vol 2 Ch 1', '2006', '2006-01-01', null],
  [1, 'stationary_combustion', 'solid_fuel',   'Sub-bituminous coal','GLOBAL','kgCO2e/GJ', 96.10, 96.10, 0.001, 0.0015, 'IPCC 2006 Vol 2 Ch 1', '2006', '2006-01-01', null],
  [1, 'stationary_combustion', 'solid_fuel',   'Lignite',         'GLOBAL', 'kgCO2e/GJ', 101.0, 101.0, 0.001, 0.0015, 'IPCC 2006 Vol 2 Ch 1', '2006', '2006-01-01', null],
  // ── DEFRA 2024 UK conversion factors (kgCO2e per kWh net) ──
  [1, 'stationary_combustion', 'gaseous_fuel', 'Natural gas',     'UK',     'kgCO2e/kWh', 0.18293, 0.18290, 0.00001, 0.00002, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', 'UK gross CV basis'],
  [1, 'stationary_combustion', 'liquid_fuel',  'Gas oil / diesel','UK',     'kgCO2e/litre', 2.66036, 2.65754, 0.00121, 0.00161, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', null],
  [1, 'stationary_combustion', 'liquid_fuel',  'LPG',             'UK',     'kgCO2e/litre', 1.55713, 1.55408, 0.00149, 0.00156, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', null],
  // ── EPA 2024 US (kgCO2 per mmBtu HHV — Tables C-1 and C-2) ──
  [1, 'stationary_combustion', 'gaseous_fuel', 'Natural gas',     'US',     'kgCO2e/mmBtu', 53.06, 53.06, 0.001, 0.0001, 'EPA Emission Factors Hub Apr 2024', '2024', '2024-04-01', null],
  [1, 'stationary_combustion', 'liquid_fuel',  'Distillate fuel oil','US',  'kgCO2e/mmBtu', 73.96, 73.96, 0.003, 0.0006, 'EPA Emission Factors Hub Apr 2024', '2024', '2024-04-01', null],
  [1, 'stationary_combustion', 'solid_fuel',   'Bituminous coal', 'US',     'kgCO2e/mmBtu', 93.40, 93.40, 0.011, 0.0016, 'EPA Emission Factors Hub Apr 2024', '2024', '2024-04-01', null],

  // ── Scope 1 mobile combustion (DEFRA 2024 UK — kgCO2e per litre) ──
  [1, 'mobile_combustion', 'road', 'Petrol (gasoline)', 'UK', 'kgCO2e/litre', 2.16802, 2.13041, 0.00064, 0.03698, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', 'Average petrol car blend'],
  [1, 'mobile_combustion', 'road', 'Diesel (avg biofuel)', 'UK', 'kgCO2e/litre', 2.51233, 2.47604, 0.00064, 0.03565, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', null],
  [1, 'mobile_combustion', 'aviation', 'Aviation kerosene (Jet A-1)', 'GLOBAL', 'kgCO2e/litre', 2.54400, 2.54400, 0, 0, 'IPCC 2006 / DEFRA 2024', '2024', '2024-06-01', 'Per ICAO methodology'],
  [1, 'mobile_combustion', 'marine', 'Marine gas oil (MGO)', 'GLOBAL', 'kgCO2e/litre', 2.77600, 2.77600, 0, 0, 'IMO 4th GHG Study 2020', '2020', '2020-01-01', null],
  [1, 'mobile_combustion', 'marine', 'Heavy fuel oil (HFO)', 'GLOBAL', 'kgCO2e/litre', 3.11400, 3.11400, 0, 0, 'IMO 4th GHG Study 2020', '2020', '2020-01-01', null],

  // ── Scope 1 fugitive — refrigerants (kgCO2e per kg refrigerant, GWP-100 per IPCC AR5) ──
  [1, 'fugitive', 'refrigerant', 'Methane (CH4) GWP-100', 'GLOBAL', 'kgCO2e/kg', 28.00, 0, 28.00, 0, 'IPCC AR5 WG1 Ch 8', 'AR5', '2014-01-01', 'GWP100 only — for refrigerant leak / fugitive accounting'],
  [1, 'fugitive', 'refrigerant', 'Nitrous oxide (N2O) GWP-100', 'GLOBAL', 'kgCO2e/kg', 265.00, 0, 0, 265.00, 'IPCC AR5 WG1 Ch 8', 'AR5', '2014-01-01', null],
  [1, 'fugitive', 'refrigerant', 'HFC-134a', 'GLOBAL', 'kgCO2e/kg', 1300.00, 0, 0, 0, 'IPCC AR5 WG1 Ch 8', 'AR5', '2014-01-01', 'Vehicle A/C and industrial chillers'],
  [1, 'fugitive', 'refrigerant', 'R-410A', 'GLOBAL', 'kgCO2e/kg', 1924.00, 0, 0, 0, 'IPCC AR5 WG1 Ch 8', 'AR5', '2014-01-01', '50/50 blend HFC-32 / HFC-125'],
  [1, 'fugitive', 'refrigerant', 'R-404A', 'GLOBAL', 'kgCO2e/kg', 3922.00, 0, 0, 0, 'IPCC AR5 WG1 Ch 8', 'AR5', '2014-01-01', null],
  [1, 'fugitive', 'refrigerant', 'HFC-32', 'GLOBAL', 'kgCO2e/kg', 677.00, 0, 0, 0, 'IPCC AR5 WG1 Ch 8', 'AR5', '2014-01-01', null],

  // ── Scope 2 purchased electricity grid mix (kgCO2e per kWh — IEA 2024 / DEFRA 2024) ──
  [2, 'purchased_electricity', 'grid', 'Grid electricity', 'UK',     'kgCO2e/kWh', 0.20705, 0.20496, 0.00050, 0.00159, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', 'Location-based 2023 UK grid average'],
  [2, 'purchased_electricity', 'grid', 'Grid electricity', 'US',     'kgCO2e/kWh', 0.38570, 0.38570, 0, 0, 'EPA eGRID 2022 (pub 2024)', '2024', '2024-01-01', 'US national average'],
  [2, 'purchased_electricity', 'grid', 'Grid electricity', 'EU',     'kgCO2e/kWh', 0.23000, 0.23000, 0, 0, 'EEA / IEA 2024', '2024', '2024-01-01', 'EU-27 average'],
  [2, 'purchased_electricity', 'grid', 'Grid electricity', 'IN',     'kgCO2e/kWh', 0.71300, 0.71300, 0, 0, 'IEA Emissions Factors 2024', '2024', '2024-01-01', 'India grid average'],
  [2, 'purchased_electricity', 'grid', 'Grid electricity', 'CN',     'kgCO2e/kWh', 0.55600, 0.55600, 0, 0, 'IEA Emissions Factors 2024', '2024', '2024-01-01', 'China grid average'],
  [2, 'purchased_electricity', 'grid', 'Grid electricity', 'JP',     'kgCO2e/kWh', 0.47300, 0.47300, 0, 0, 'IEA Emissions Factors 2024', '2024', '2024-01-01', null],
  [2, 'purchased_electricity', 'grid', 'Grid electricity', 'AU',     'kgCO2e/kWh', 0.63400, 0.63400, 0, 0, 'IEA Emissions Factors 2024', '2024', '2024-01-01', null],
  [2, 'purchased_electricity', 'grid', 'Grid electricity', 'CA',     'kgCO2e/kWh', 0.12000, 0.12000, 0, 0, 'IEA Emissions Factors 2024', '2024', '2024-01-01', 'High hydro share'],
  [2, 'purchased_electricity', 'grid', 'Grid electricity', 'DE',     'kgCO2e/kWh', 0.38000, 0.38000, 0, 0, 'IEA Emissions Factors 2024', '2024', '2024-01-01', null],
  [2, 'purchased_electricity', 'grid', 'Grid electricity', 'FR',     'kgCO2e/kWh', 0.05300, 0.05300, 0, 0, 'IEA Emissions Factors 2024', '2024', '2024-01-01', 'High nuclear share'],
  [2, 'purchased_electricity', 'grid', 'Grid electricity', 'GLOBAL', 'kgCO2e/kWh', 0.47500, 0.47500, 0, 0, 'IEA Emissions Factors 2024', '2024', '2024-01-01', 'World average'],
  [2, 'purchased_electricity', 'renewable', 'I-REC / EAC backed renewable', 'GLOBAL', 'kgCO2e/kWh', 0.00000, 0, 0, 0, 'GHG Protocol Scope 2 Guidance', '2015', '2015-01-01', 'Market-based zero with valid contractual instrument'],

  // ── Scope 2 purchased steam / district heating ──
  [2, 'purchased_heat', 'steam',     'District steam',  'UK', 'kgCO2e/kWh', 0.17081, 0.17081, 0, 0, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', null],
  [2, 'purchased_heat', 'hot_water', 'District heating','UK', 'kgCO2e/kWh', 0.16952, 0.16952, 0, 0, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', null],

  // ── Scope 3 Cat 4 transportation (kgCO2e per tonne-km, DEFRA 2024) ──
  [3, 'cat4_upstream_transport', 'road',     'HGV (avg laden)',          'UK', 'kgCO2e/tonne.km', 0.10713, 0.10619, 0.00006, 0.00088, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', 'Articulated >33t average'],
  [3, 'cat4_upstream_transport', 'road',     'Van (Class III, diesel)',  'UK', 'kgCO2e/tonne.km', 0.59538, 0.58867, 0.00018, 0.00653, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', null],
  [3, 'cat4_upstream_transport', 'rail',     'Freight rail',             'UK', 'kgCO2e/tonne.km', 0.02732, 0.02711, 0.00002, 0.00019, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', null],
  [3, 'cat4_upstream_transport', 'sea',      'Container ship',           'GLOBAL', 'kgCO2e/tonne.km', 0.01614, 0.01614, 0, 0, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', null],
  [3, 'cat4_upstream_transport', 'air',      'Air freight long-haul',    'GLOBAL', 'kgCO2e/tonne.km', 0.83336, 0.83336, 0, 0, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', 'Includes RFI 1.9 multiplier'],

  // ── Scope 3 Cat 6 business travel (kgCO2e per passenger-km, DEFRA 2024) ──
  [3, 'cat6_business_travel', 'air_short_haul',  'Flight short-haul (economy)', 'GLOBAL', 'kgCO2e/passenger.km', 0.15102, 0.15102, 0, 0, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', '<3700km, with RFI'],
  [3, 'cat6_business_travel', 'air_medium_haul', 'Flight medium-haul (economy)','GLOBAL', 'kgCO2e/passenger.km', 0.13386, 0.13386, 0, 0, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', null],
  [3, 'cat6_business_travel', 'air_long_haul',   'Flight long-haul (economy)',  'GLOBAL', 'kgCO2e/passenger.km', 0.14787, 0.14787, 0, 0, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', '>3700km, with RFI'],
  [3, 'cat6_business_travel', 'air_long_haul',   'Flight long-haul (business)', 'GLOBAL', 'kgCO2e/passenger.km', 0.42884, 0.42884, 0, 0, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', null],
  [3, 'cat6_business_travel', 'rail',            'National rail',               'UK', 'kgCO2e/passenger.km', 0.03546, 0.03543, 0.00001, 0.00002, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', null],
  [3, 'cat6_business_travel', 'hotel',           'Hotel night',                 'UK', 'kgCO2e/room.night', 8.860, 8.860, 0, 0, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', 'Per room per night'],

  // ── Scope 3 Cat 7 employee commute (kgCO2e per passenger-km, DEFRA 2024) ──
  [3, 'cat7_employee_commute', 'car',  'Car (avg, all fuels)', 'UK', 'kgCO2e/passenger.km', 0.16983, 0.16802, 0.00006, 0.00175, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', null],
  [3, 'cat7_employee_commute', 'bus',  'Local bus',            'UK', 'kgCO2e/passenger.km', 0.11774, 0.11710, 0.00005, 0.00059, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', null],
  [3, 'cat7_employee_commute', 'rail', 'National rail',        'UK', 'kgCO2e/passenger.km', 0.03546, 0.03543, 0.00001, 0.00002, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', null],
  [3, 'cat7_employee_commute', 'underground', 'London Underground','UK','kgCO2e/passenger.km', 0.02781, 0.02781, 0, 0, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', null],

  // ── Scope 3 Cat 10 end-of-life treatment (kgCO2e per tonne, DEFRA 2024) ──
  [3, 'cat10_eol_treatment', 'landfill',     'Plastic to landfill',     'UK', 'kgCO2e/tonne', 8.948,   8.948, 0, 0, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', 'Inert in landfill'],
  [3, 'cat10_eol_treatment', 'incineration', 'Plastic incineration',    'UK', 'kgCO2e/tonne', 21.281, 21.281, 0, 0, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', null],
  [3, 'cat10_eol_treatment', 'recycling',    'Paper / cardboard recycling','UK','kgCO2e/tonne', 21.358, 21.358, 0, 0, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', null],
  [3, 'cat10_eol_treatment', 'landfill',     'Paper / cardboard landfill', 'UK','kgCO2e/tonne', 1041.79, 1041.79, 0, 0, 'DEFRA UK GHG Conversion Factors 2024', '2024', '2024-06-01', 'Large methane component included'],
]

export async function seedEmissionFactors(sql: Sql): Promise<{ global: number; cn: number }> {
  for (const [scope, cat, sub, fa, region, unit, co2e, co2, ch4, n2o, source, sver, vfrom, notes] of GLOBAL_EMISSION_FACTORS) {
    await sql`
      INSERT INTO emission_factors
        (scope, category, subcategory, fuel_or_activity, region, unit,
         co2e_per_unit, co2_per_unit, ch4_per_unit, n2o_per_unit,
         source, source_version, valid_from, notes)
      VALUES
        (${scope}, ${cat}, ${sub}, ${fa}, ${region}, ${unit},
         ${co2e}, ${co2}, ${ch4}, ${n2o},
         ${source}, ${sver}, ${vfrom}, ${notes})
      ON CONFLICT DO NOTHING
    `
  }
  const cn = await seedCnEmissionFactors(sql)
  return { global: GLOBAL_EMISSION_FACTORS.length, cn }
}
