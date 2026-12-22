/**
 * How a cited value is printed — the same in the editor chip, the read-through
 * preview, the PDF and the DOCX, so a number can never read differently in two
 * places. The unit is part of the rendering, never typed by the author.
 *
 * zh: `273,744 吨二氧化碳当量`; en: `273,744 tCO₂e`. A half-width space
 * separates digits from Chinese text (05-china §8).
 */
import type { ReportLanguage } from './outlines.js'

const UNIT_LABELS: Record<string, { zh: string; en: string }> = {
  tco2e: { zh: '吨二氧化碳当量', en: 'tCO₂e' },
  'tonnes co2e': { zh: '吨二氧化碳当量', en: 'tCO₂e' },
  kgco2e: { zh: '千克二氧化碳当量', en: 'kgCO₂e' },
  mwh: { zh: '兆瓦时', en: 'MWh' },
  kwh: { zh: '千瓦时', en: 'kWh' },
  gj: { zh: '吉焦', en: 'GJ' },
  tce: { zh: '吨标准煤', en: 'tce' },
  m3: { zh: '立方米', en: 'm³' },
  ml: { zh: '兆升', en: 'ML' },
  'megalitres consumed': { zh: '兆升', en: 'ML' },
  t: { zh: '吨', en: 't' },
  tonnes: { zh: '吨', en: 'tonnes' },
  count: { zh: '', en: '' },
  '%': { zh: '%', en: '%' },
  cny: { zh: '元', en: 'CNY' },
}

export function unitLabel(unit: string | null | undefined, language: ReportLanguage): string {
  if (!unit) return ''
  const hit = UNIT_LABELS[unit.trim().toLowerCase()]
  return hit ? hit[language] : unit
}

/** Decimal string → grouped number in the report language, keeping the stored precision. */
export function formatDecimal(value: string, language: ReportLanguage): string {
  const [, sign = '', digits, frac] = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim()) ?? []
  if (digits === undefined) return value
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  void language // both editions group with a comma (GB/T 15835 allows it in tables and reports)
  return `${sign}${grouped}${frac ? `.${frac}` : ''}`
}

/** `273,744 吨二氧化碳当量` / `273,744 tCO₂e` / `28%`. */
export function formatCitedValue(value: string, unit: string | null | undefined, language: ReportLanguage): string {
  const n = formatDecimal(value, language)
  const u = unitLabel(unit, language)
  if (!u) return n
  if (u === '%') return `${n}%`
  return `${n} ${u}`
}

/** zh placeholder for a citation that is not (or no longer) approved. Never exported. */
export function pendingPlaceholder(label: string, language: ReportLanguage): string {
  return language === 'zh' ? `【待审定数据：${label}】` : `[Pending approval: ${label}]`
}

/** Normalise a Postgres numeric / JS number into the decimal string the snapshot stores. */
export function toDecimalString(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : null
  const s = String(v).trim()
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null
  // Trim insignificant trailing zeros of the fraction: 58.40 → 58.4, 12.000 → 12.
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s
}
