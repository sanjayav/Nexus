import { units as EN_UNITS } from '../i18n/locales/en/calculators.json'

/**
 * Unit words in the UI language.
 *
 * Units are stored as their canonical English text ("tonnes", "megalitres
 * consumed", "kgCO2e/litre"). The words are translated through
 * `calculators.units.*`, looked up by the English text; symbols (kWh, tCO2e,
 * GJ) have no entry and pass through. This is the one place that knows the
 * mapping: `fmt.unit` / `fmt.exact` (src/lib/fmt.ts) call it, so every unit
 * rendered through `fmt` follows the active language.
 */

/** Minimal translate signature: the `t` from `useTranslation()` or `i18n.t`. */
type TFn = (key: string, options?: Record<string, unknown>) => string

/** English text → key, built once (always bundled: a zh session never loads the en chunk). */
const KEY_BY_ENGLISH = new Map(Object.entries(EN_UNITS as Record<string, string>).map(([k, v]) => [v, k]))

function word(t: TFn, english: string): string {
  const key = KEY_BY_ENGLISH.get(english)
  return key ? t(`calculators.units.${key}`, { defaultValue: english }) : english
}

/**
 * Localise a unit ("Million tons", "megalitres", "tCO2e/EUR million"). A known
 * phrase is translated whole; otherwise each "/"-separated part is (so
 * "kgCO2e/m²/yr" → "kgCO2e/m²/年"). Codes like kWh / tCO2e pass through.
 */
export function localizeUnit(t: TFn, unit: string | undefined | null): string {
  if (!unit) return unit ?? ''
  const whole = word(t, unit)
  if (whole !== unit || !unit.includes('/')) return whole
  return unit
    .split('/')
    .map((part) => {
      const trimmed = part.trim()
      const local = word(t, trimmed)
      return local === trimmed ? part : part.replace(trimmed, local)
    })
    .join('/')
}
