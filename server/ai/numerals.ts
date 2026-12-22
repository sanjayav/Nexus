/**
 * Numeral check for generated text: every figure the model writes must come
 * from somewhere — a cited value, the user's own text, or the data a tool
 * returned. Anything else is reported back to the client so the interface can
 * mark it; nothing is silently rewritten.
 *
 * What counts as a numeral: runs of digits with optional thousands
 * separators, a decimal part and a trailing percent sign, in ASCII or
 * full-width form. What does not:
 *   - identifiers: framework and standard codes ("GRI 305-1", "ESRS E1-6",
 *     "IFRS S2", "GB/T 32150", "ISO 14064-1"), "Scope 1" / "范围1",
 *     "Category 3" / "类别3", citation markers "[c12]", and digits inside a
 *     unit or formula ("tCO2e", "m3", "PM2.5");
 *   - list numbering at the start of a line ("1." "2)" "（3）");
 *   - small counts (integers 0–10 with no percent sign), which are how prose
 *     enumerates things ("three sites" written as "3 sites").
 * Comparison is numeric, so "1,234.50" matches a source value "1234.5".
 * Chinese numerals written in characters (三百) are not checked.
 */
import type { AiNumeralCheck, AiUnverifiedNumeral } from '../../shared/contracts/ai.js'

const IDENTIFIER_PATTERNS: RegExp[] = [
  // Citation and source markers.
  /\[[a-z]\d+\]/g,
  // GRI 305-1, ESRS E1-6, IFRS S2, TCFD …, GB/T 32150-2015, ISO 14064-1, HJ 2.2, A1.1 (HKEX KPI).
  /\b[A-Z]{2,}(?:\/[A-Z])?[A-Za-z]*[ -]?[A-Z]?\d+(?:[-.:–]\d+)*[a-z]?\b/g,
  /\b[A-Z]\d+(?:[-.]\d+)*\b/g,
  // Units and formulas with a digit inside a word: tCO2e, CO2, CH4, N2O, SF6, m3, PM2.5, Q1.
  /\b[A-Za-z]+\d+(?:\.\d+)?[A-Za-z]*\b/g,
  // Scope / category numbering.
  /\b(?:Scopes?|Categor(?:y|ies)|Cat\.?|Tier|Article|Part|Appendix|Annex|Section|Chapter|Table|Figure|Phase|Level)\s?\d+(?:\s?(?:[,/&+-]|and|or|to)\s?\d+)*/gi,
  /(?:范围|范畴|类别|第|附录|表|图|等级|条款)\s?\d+(?:\s?[、,，/和及与至-]\s?\d+)*/g,
]

const LIST_MARKER = /^[ \t>*-]*(?:\d{1,2}[.)、]|[（(]\d{1,2}[)）])(?=\s)/gm

const NUMERAL = /[0-9０-９](?:[0-9０-９]|[,，](?=[0-9０-９]{3}(?![0-9０-９])))*(?:[.．][0-9０-９]+)?\s?[%％‰]?/g

function toAscii(s: string): string {
  return s
    .replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xff10 + 48))
    .replace(/[，]/g, ',')
    .replace(/[．]/g, '.')
    .replace(/[％]/g, '%')
}

/** The number a numeral denotes; a percent sign is ignored ("12.5%" → 12.5). */
function valueOf(raw: string): number {
  return Number(toAscii(raw).replace(/[,%‰\s]/g, ''))
}

/** Replace every identifier with spaces of the same length, so offsets stay valid. */
function maskIdentifiers(text: string): string {
  let out = text
  for (const re of [...IDENTIFIER_PATTERNS, LIST_MARKER]) {
    out = out.replace(re, (m) => ' '.repeat(m.length))
  }
  return out
}

export interface NumeralHit {
  text: string
  value: number
  percent: boolean
  start: number
  end: number
}

/** Every checked numeral of the text, with offsets into the original string. */
export function extractNumerals(text: string): NumeralHit[] {
  const masked = maskIdentifiers(text)
  const hits: NumeralHit[] = []
  for (const m of masked.matchAll(NUMERAL)) {
    const raw = m[0].trimEnd()
    const value = valueOf(raw)
    if (!Number.isFinite(value)) continue
    hits.push({ text: raw, value, percent: /[%％‰]$/.test(raw), start: m.index, end: m.index + raw.length })
  }
  return hits
}

/** The set of numbers that appear in the given source texts (identifiers included: a superset is harmless). */
export function allowedNumbers(sources: Iterable<string | null | undefined>): Set<number> {
  const allowed = new Set<number>()
  for (const s of sources) {
    if (!s) continue
    for (const m of s.matchAll(NUMERAL)) {
      const v = valueOf(m[0])
      if (Number.isFinite(v)) allowed.add(v)
    }
  }
  return allowed
}

const SMALL_COUNT_MAX = 10

function matches(hit: NumeralHit, allowed: Set<number>): boolean {
  if (allowed.has(hit.value)) return true
  // A stored ratio 0.125 may be written as 12.5%.
  if (hit.percent && allowed.has(Number((hit.value / 100).toPrecision(12)))) return true
  return !hit.percent && Number.isInteger(hit.value) && hit.value >= 0 && hit.value <= SMALL_COUNT_MAX
}

/**
 * Check `text` against the numbers it may use. `sources` are texts whose
 * numerals are legitimate (cited values, the user's selection and
 * instruction, tool results); `values` are extra exact numbers.
 */
export function checkNumerals(
  text: string,
  sources: Iterable<string | null | undefined>,
  values: Iterable<number> = [],
): AiNumeralCheck {
  const allowed = allowedNumbers(sources)
  for (const v of values) if (Number.isFinite(v)) allowed.add(v)
  const unverified: AiUnverifiedNumeral[] = extractNumerals(text)
    .filter((h) => !matches(h, allowed))
    .map((h) => ({ text: h.text, start: h.start, end: h.end }))
  return { verified: unverified.length === 0, unverified }
}
