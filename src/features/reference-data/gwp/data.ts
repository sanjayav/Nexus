/**
 * IPCC Global Warming Potential reference values (AR5 2013, AR6 2021).
 * Static, published reference data: the same for every organisation.
 */
export interface GwpRecord {
  id: string
  name: string
  formula: string
  casNumber: string
  category: GwpCategory
  gwp100_ar5: number
  gwp100_ar6: number
  gwp20_ar6: number
  lifetime: string
  source: string
  notes?: string
  isCommon: boolean
}

export type GwpCategory = 'Common GHG' | 'HFC' | 'PFC' | 'Fluorinated' | 'Refrigerant Blend' | 'Natural Refrigerant'

/** Which published value set the table shows. */
export type GwpSet = 'ar6_100' | 'ar5_100' | 'ar6_20'
export const GWP_SETS: GwpSet[] = ['ar6_100', 'ar5_100', 'ar6_20']

export function gwpValue(g: GwpRecord, set: GwpSet): number {
  return set === 'ar6_20' ? g.gwp20_ar6 : set === 'ar5_100' ? g.gwp100_ar5 : g.gwp100_ar6
}

/** Stable category value → i18n key under `gwp.categories`. */
export const CATEGORY_KEYS: Record<GwpCategory, string> = {
  'Common GHG': 'commonGhg',
  HFC: 'hfc',
  PFC: 'pfc',
  Fluorinated: 'fluorinated',
  'Refrigerant Blend': 'refrigerantBlend',
  'Natural Refrigerant': 'naturalRefrigerant',
}

export const GWP_DATA: GwpRecord[] = [
  // Common GHGs
  {
    id: 'gwp-001',
    name: 'Carbon Dioxide',
    formula: 'CO₂',
    casNumber: '124-38-9',
    category: 'Common GHG',
    gwp100_ar5: 1,
    gwp100_ar6: 1,
    gwp20_ar6: 1,
    lifetime: 'Variable',
    source: 'IPCC AR6 (2021)',
    isCommon: true,
  },
  {
    id: 'gwp-002',
    name: 'Methane (Fossil)',
    formula: 'CH₄',
    casNumber: '74-82-8',
    category: 'Common GHG',
    gwp100_ar5: 30,
    gwp100_ar6: 29.8,
    gwp20_ar6: 82.5,
    lifetime: '11.8 years',
    source: 'IPCC AR6 (2021)',
    isCommon: true,
    notes: 'AR6 includes climate-carbon feedback. Fossil vs biogenic distinction introduced.',
  },
  {
    id: 'gwp-003',
    name: 'Methane (Biogenic)',
    formula: 'CH₄',
    casNumber: '74-82-8',
    category: 'Common GHG',
    gwp100_ar5: 28,
    gwp100_ar6: 27.0,
    gwp20_ar6: 80.8,
    lifetime: '11.8 years',
    source: 'IPCC AR6 (2021)',
    isCommon: true,
    notes: 'Biogenic methane has slightly lower GWP due to carbon cycle accounting.',
  },
  {
    id: 'gwp-004',
    name: 'Nitrous Oxide',
    formula: 'N₂O',
    casNumber: '10024-97-2',
    category: 'Common GHG',
    gwp100_ar5: 265,
    gwp100_ar6: 273,
    gwp20_ar6: 273,
    lifetime: '109 years',
    source: 'IPCC AR6 (2021)',
    isCommon: true,
  },

  // HFCs
  {
    id: 'gwp-005',
    name: 'HFC-23',
    formula: 'CHF₃',
    casNumber: '75-46-7',
    category: 'HFC',
    gwp100_ar5: 12400,
    gwp100_ar6: 14600,
    gwp20_ar6: 12400,
    lifetime: '228 years',
    source: 'IPCC AR6 (2021)',
    isCommon: false,
  },
  {
    id: 'gwp-006',
    name: 'HFC-32',
    formula: 'CH₂F₂',
    casNumber: '75-10-5',
    category: 'HFC',
    gwp100_ar5: 677,
    gwp100_ar6: 771,
    gwp20_ar6: 2693,
    lifetime: '5.4 years',
    source: 'IPCC AR6 (2021)',
    isCommon: true,
    notes: 'Used in R-410A blend. Low-GWP alternative to R-22.',
  },
  {
    id: 'gwp-007',
    name: 'HFC-125',
    formula: 'CHF₂CF₃',
    casNumber: '354-33-6',
    category: 'HFC',
    gwp100_ar5: 3170,
    gwp100_ar6: 3740,
    gwp20_ar6: 6740,
    lifetime: '30 years',
    source: 'IPCC AR6 (2021)',
    isCommon: false,
  },
  {
    id: 'gwp-008',
    name: 'HFC-134a',
    formula: 'CH₂FCF₃',
    casNumber: '811-97-2',
    category: 'HFC',
    gwp100_ar5: 1300,
    gwp100_ar6: 1530,
    gwp20_ar6: 4144,
    lifetime: '14 years',
    source: 'IPCC AR6 (2021)',
    isCommon: true,
    notes: 'Most widely used automotive refrigerant. Being phased down under Kigali Amendment.',
  },
  {
    id: 'gwp-009',
    name: 'HFC-143a',
    formula: 'CH₃CF₃',
    casNumber: '420-46-2',
    category: 'HFC',
    gwp100_ar5: 4800,
    gwp100_ar6: 5810,
    gwp20_ar6: 7840,
    lifetime: '51 years',
    source: 'IPCC AR6 (2021)',
    isCommon: false,
  },
  {
    id: 'gwp-010',
    name: 'HFC-152a',
    formula: 'CH₃CHF₂',
    casNumber: '75-37-6',
    category: 'HFC',
    gwp100_ar5: 138,
    gwp100_ar6: 164,
    gwp20_ar6: 591,
    lifetime: '1.6 years',
    source: 'IPCC AR6 (2021)',
    isCommon: false,
  },
  {
    id: 'gwp-011',
    name: 'HFC-227ea',
    formula: 'CF₃CHFCF₃',
    casNumber: '431-89-0',
    category: 'HFC',
    gwp100_ar5: 3350,
    gwp100_ar6: 3600,
    gwp20_ar6: 5850,
    lifetime: '36 years',
    source: 'IPCC AR6 (2021)',
    isCommon: false,
  },
  {
    id: 'gwp-012',
    name: 'HFC-245fa',
    formula: 'CHF₂CH₂CF₃',
    casNumber: '460-73-1',
    category: 'HFC',
    gwp100_ar5: 858,
    gwp100_ar6: 962,
    gwp20_ar6: 2920,
    lifetime: '7.9 years',
    source: 'IPCC AR6 (2021)',
    isCommon: false,
  },

  // PFCs
  {
    id: 'gwp-013',
    name: 'PFC-14 (CF₄)',
    formula: 'CF₄',
    casNumber: '75-73-0',
    category: 'PFC',
    gwp100_ar5: 6630,
    gwp100_ar6: 7380,
    gwp20_ar6: 5300,
    lifetime: '50,000 years',
    source: 'IPCC AR6 (2021)',
    isCommon: true,
    notes: 'Extremely long atmospheric lifetime. Primary PFC from aluminium smelting.',
  },
  {
    id: 'gwp-014',
    name: 'PFC-116 (C₂F₆)',
    formula: 'C₂F₆',
    casNumber: '76-16-4',
    category: 'PFC',
    gwp100_ar5: 11100,
    gwp100_ar6: 12400,
    gwp20_ar6: 8940,
    lifetime: '10,000 years',
    source: 'IPCC AR6 (2021)',
    isCommon: false,
  },
  {
    id: 'gwp-015',
    name: 'PFC-218 (C₃F₈)',
    formula: 'C₃F₈',
    casNumber: '76-19-7',
    category: 'PFC',
    gwp100_ar5: 8900,
    gwp100_ar6: 9290,
    gwp20_ar6: 6680,
    lifetime: '2,600 years',
    source: 'IPCC AR6 (2021)',
    isCommon: false,
  },

  // SF₆ & NF₃
  {
    id: 'gwp-016',
    name: 'Sulphur Hexafluoride',
    formula: 'SF₆',
    casNumber: '2551-62-4',
    category: 'Fluorinated',
    gwp100_ar5: 23500,
    gwp100_ar6: 25200,
    gwp20_ar6: 18300,
    lifetime: '3,200 years',
    source: 'IPCC AR6 (2021)',
    isCommon: true,
    notes: 'Highest GWP of any gas measured. Used in electrical switchgear. F-gas regulations apply.',
  },
  {
    id: 'gwp-017',
    name: 'Nitrogen Trifluoride',
    formula: 'NF₃',
    casNumber: '7783-54-2',
    category: 'Fluorinated',
    gwp100_ar5: 16100,
    gwp100_ar6: 17400,
    gwp20_ar6: 13400,
    lifetime: '569 years',
    source: 'IPCC AR6 (2021)',
    isCommon: false,
  },

  // Refrigerant blends
  {
    id: 'gwp-018',
    name: 'R-404A (Blend)',
    formula: 'R-404A',
    casNumber: 'Blend',
    category: 'Refrigerant Blend',
    gwp100_ar5: 3922,
    gwp100_ar6: 4728,
    gwp20_ar6: 7476,
    lifetime: 'N/A',
    source: 'IPCC AR6 (2021)',
    isCommon: true,
    notes: 'HFC-125/143a/134a (44/52/4%). Common in commercial refrigeration. Being phased down.',
  },
  {
    id: 'gwp-019',
    name: 'R-410A (Blend)',
    formula: 'R-410A',
    casNumber: 'Blend',
    category: 'Refrigerant Blend',
    gwp100_ar5: 1924,
    gwp100_ar6: 2256,
    gwp20_ar6: 4710,
    lifetime: 'N/A',
    source: 'IPCC AR6 (2021)',
    isCommon: true,
    notes: 'HFC-32/125 (50/50%). Standard in air conditioning. R-32 is lower-GWP single-component alternative.',
  },
  {
    id: 'gwp-020',
    name: 'R-407C (Blend)',
    formula: 'R-407C',
    casNumber: 'Blend',
    category: 'Refrigerant Blend',
    gwp100_ar5: 1624,
    gwp100_ar6: 1908,
    gwp20_ar6: 4540,
    lifetime: 'N/A',
    source: 'IPCC AR6 (2021)',
    isCommon: false,
  },
  {
    id: 'gwp-021',
    name: 'R-507A (Blend)',
    formula: 'R-507A',
    casNumber: 'Blend',
    category: 'Refrigerant Blend',
    gwp100_ar5: 3985,
    gwp100_ar6: 4775,
    gwp20_ar6: 7290,
    lifetime: 'N/A',
    source: 'IPCC AR6 (2021)',
    isCommon: false,
  },

  // Natural refrigerants (low GWP)
  {
    id: 'gwp-022',
    name: 'R-290 (Propane)',
    formula: 'C₃H₈',
    casNumber: '74-98-6',
    category: 'Natural Refrigerant',
    gwp100_ar5: 3,
    gwp100_ar6: 0.02,
    gwp20_ar6: 0.072,
    lifetime: '12 days',
    source: 'IPCC AR6 (2021)',
    isCommon: true,
    notes: 'Natural refrigerant with near-zero GWP. Flammable (A3 safety class).',
  },
  {
    id: 'gwp-023',
    name: 'R-744 (CO₂)',
    formula: 'CO₂',
    casNumber: '124-38-9',
    category: 'Natural Refrigerant',
    gwp100_ar5: 1,
    gwp100_ar6: 1,
    gwp20_ar6: 1,
    lifetime: 'Variable',
    source: 'IPCC AR6 (2021)',
    isCommon: true,
  },
  {
    id: 'gwp-024',
    name: 'R-717 (Ammonia)',
    formula: 'NH₃',
    casNumber: '7664-41-7',
    category: 'Natural Refrigerant',
    gwp100_ar5: 0,
    gwp100_ar6: 0,
    gwp20_ar6: 0,
    lifetime: 'Days',
    source: 'IPCC AR6 (2021)',
    isCommon: true,
    notes: 'Zero GWP. Toxic and flammable but widely used in industrial refrigeration.',
  },
]

export const GWP_CATEGORIES = Object.keys(CATEGORY_KEYS) as GwpCategory[]

/** AR5 → AR6 change of the 100-year value, in percent (null when AR5 is 0). */
export function ar5ToAr6Change(g: GwpRecord): number | null {
  return g.gwp100_ar5 > 0 ? ((g.gwp100_ar6 - g.gwp100_ar5) / g.gwp100_ar5) * 100 : null
}

/** Position on a log scale 0–100 (values span six orders of magnitude). */
export function logShare(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0
  return Math.min((Math.log10(value + 1) / Math.log10(max + 1)) * 100, 100)
}
