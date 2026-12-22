import type { TFunction } from 'i18next'
import { localizeCalcNote } from '../../calculators/labels'
import { notes as EN_NOTES } from '../../i18n/locales/en/scope3.json'

/**
 * Scope 3 methods report their working in `breakdown` with self-describing
 * keys: factors as `<kind>_<kg|t>CO2e_per_<denominator>` (e.g.
 * `ef_kgCO2e_per_pkm`, `factor_kgCO2e_per_USD`), masses as
 * `<name>_<kg|t>CO2e`, everything else as a plain quantity. This turns them
 * into display rows, pulling the factor out for the provenance block.
 */
const FACTOR = /^(ef|factor|wtt|processing_ef|treatment_ef)_(kg|t)CO2e_per_([A-Za-z]+)$/
const MASS = /^([a-z_]+)_(kg|t)CO2e$/

export interface BuiltInFactor {
  /** Translation key suffix under `scope3.factorKind`. */
  kind: string
  value: number
  /** Display unit, e.g. "kgCO₂e/pkm". */
  unit: string
}

export interface BreakdownRow {
  key: string
  label: string
  value: number | string
  unit?: string
}

const humanise = (key: string) => key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())

export function readBreakdown(
  t: TFunction,
  breakdown: Record<string, number | string> | undefined,
): { factor: BuiltInFactor | null; rows: BreakdownRow[] } {
  let factor: BuiltInFactor | null = null
  const rows: BreakdownRow[] = []
  for (const [key, value] of Object.entries(breakdown ?? {})) {
    const fm = FACTOR.exec(key)
    if (fm && typeof value === 'number' && !factor) {
      factor = { kind: fm[1], value, unit: `${fm[2]}CO₂e/${t(`scope3.denominator.${fm[3]}`, { defaultValue: fm[3] })}` }
      continue
    }
    const mm = MASS.exec(key)
    if (mm) {
      rows.push({
        key,
        label: t(`scope3.breakdown.${mm[1]}`, { defaultValue: humanise(mm[1]) }),
        value,
        unit: `${mm[2]}CO₂e`,
      })
      continue
    }
    rows.push({ key, label: t(`scope3.breakdown.${key}`, { defaultValue: humanise(key) }), value })
  }
  return { factor, rows }
}

/**
 * Result notes arrive as canonical English text from shared/calc. Resolve
 * them against the English `scope3.notes` table bundled here (a few hundred
 * bytes) rather than the en dictionary at runtime: zh sessions never load
 * the en bundle, so a runtime reverse lookup would leave notes in English.
 */
const NOTE_KEY = new Map<string, string>(Object.entries(EN_NOTES).map(([k, v]) => [v, k]))

export function localizeNote(t: TFunction, note: string): string {
  const key = NOTE_KEY.get(note)
  return key ? t(`scope3.notes.${key}`) : localizeCalcNote(t, note)
}
