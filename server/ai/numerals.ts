/**
 * Numeral check for generated text: every figure the model writes must come
 * from somewhere — a cited value, the user's own text, or a typed fact a tool
 * returned. Anything else is reported back to the client so the interface can
 * mark it; nothing is silently rewritten.
 *
 * What counts as a numeral:
 *   - runs of digits with optional thousands separators, a decimal part and a
 *     percent sign, in ASCII or full-width form, with an optional magnitude
 *     word ("27.4 万", "2.7 million", "274k");
 *   - Chinese numerals written in characters: 二十七万, 三点五亿, 二〇二六,
 *     百分之五, 三成, 三分之一. A run that looks like a number but cannot be
 *     parsed is reported as unverified.
 * What does not:
 *   - identifiers: framework and standard codes from a fixed list ("GRI
 *     305-1", "ESRS E1-6", "IFRS S2", "GB/T 32150", "ISO 14064-1"), short
 *     codes ("A1.1", "Q4"), "Scope 1" / "范围1", "Category 3" / "类别3",
 *     "Table 5" / "第 3 章" (one or two digits only), citation markers
 *     "[c12]", and digits inside a unit or formula ("tCO2e", "m3", "PM2.5").
 *     Currency codes and arbitrary letter prefixes are not identifiers:
 *     "RMB 5000000" and "X99999" are checked;
 *   - list numbering at the start of a line ("1." "2)" "（3）");
 *   - a date or time of day that one of the source dates confirms
 *     ("31 March 2026", "2026年3月31日" for a source date 2026-03-31);
 *   - small counts: integers 0–10 with no unit, percent sign or currency
 *     ("3 sites"). "9 tCO2e" and "三吨" are figures and are checked.
 *
 * What a numeral may match (the sources):
 *   - `values`: typed numbers (stored values, computed totals, percentage
 *     changes, counts, citation values, years that are data);
 *   - `sources`: prose whose digits are legitimate (the user's own messages,
 *     a narrative a tool returned). Identifiers and ISO dates inside it are
 *     not figures;
 *   - `dates`: ISO dates and timestamps; they confirm dates in the text and
 *     nothing else, so "31" and "2026" of a due date verify no figure.
 * Tool results are turned into these by `collectFacts`, which reads typed
 * fields only: a UUID, a link, a file size or a date never becomes a number.
 * Comparison is numeric, so "1,234.50" matches a source value "1234.5".
 */
import type { AiNumeralCheck, AiUnverifiedNumeral } from '../../shared/contracts/ai.js'

// ─── Units ─────────────────────────────────────────────────────────────────

/** A unit, magnitude or percent sign right after a number: the number is a figure, not a count. */
const UNIT_SRC = String.raw`\s?(?:[%‰]|(?:tCO2e?|tCO₂e?|kgCO2e?|kgCO₂e?|CO2e?|CO₂e?|tonnes?|tons?|kt|Mt|Gt|kg|mg|lb|t|g|kWh|MWh|GWh|TWh|Wh|kW|MW|GW|kJ|MJ|GJ|TJ|PJ|J|kL|ML|L|l|litres?|liters?|gallons?|m3|m³|m2|m²|km2|km²|km|ha|hectares?|ppm|ppb|USD|RMB|CNY|EUR|HKD|GBP|JPY|SGD|yuan|dollars?|euros?|thousand|million|billion|trillion|bn|mn|k|K|M|percent|per\s?cent|percentage\spoints?|pp|bps)(?![A-Za-z])|(?:吨|千克|公斤|克|千瓦时|兆瓦时|吉瓦时|度电|千瓦|兆瓦|吉瓦|千焦|兆焦|吉焦|太焦|焦|立方米|平方米|公顷|公里|千米|升|元|千|百|十万|万|亿|成|倍|个百分点|百分点))`
const UNIT_AFTER = new RegExp(`^${UNIT_SRC}`)
const NOT_UNIT = `(?!${UNIT_SRC})`
const CURRENCY_BEFORE = /(?:[$¥€£]|(?:USD|RMB|CNY|EUR|HKD|GBP|JPY|SGD|US\$|HK\$)\s?)$/
const PERCENT_AFTER = /^\s?(?:[%‰]|percent(?![A-Za-z])|per\s?cent(?![A-Za-z]))/

// ─── Identifiers ───────────────────────────────────────────────────────────

const IDENTIFIER_PATTERNS: RegExp[] = [
  // Citation and source markers.
  /\[[a-z]\d+\]/g,
  // Standards, by name: GRI 305-1, ESRS E1-6, IFRS S2, GB/T 32150-2015, ISO 14064-1, HJ 2.2, AA1000.
  /(?<![A-Za-z])(?:GRI|ESRS|IFRS|IAS|ISSB|SASB|TCFD|TNFD|CDP|SDGs?|ISO(?:\/IEC)?|IEC|ISAE|ISSA|AA|GB(?:\/[TZ])?|HJ(?:\/T)?|DB\d{2}(?:\/T)?|HKEX|SSE|SZSE|CSRD|SFDR)[ -]?[A-Z]?\d{1,5}(?:[-.:–]\d{1,4})*[a-z]?(?!\d|,\d{3})/g,
  // Short codes: one or two capitals and one or two digits (A1.1, E1-6, S2, Q4, H1, AR6, PM10, PM2.5).
  /(?<![A-Za-z0-9])[A-Z]{1,2}\d{1,2}(?:[-.]\d{1,2})*(?![\d,A-Za-z]|\.\d)/g,
  // Gases and units with a digit in the name; they may follow a number without a space (500tCO2e).
  /(?<![A-Za-z])(?:t|kg|g|kt|Mt|Gt)?CO2(?:-?eq?)?(?![A-Za-z0-9])/g,
  /(?<![A-Za-z])(?:CH4|N2O|SF6|NF3|SO2|NO2|NH3|O3|H2O|H2|PM2\.5|PM10|(?:HCFC|HFC|PFC|CFC)-?\d{1,4}[a-z]{0,2}|R-?\d{2,4}[A-Za-z]?)(?![A-Za-z0-9])/g,
  /(?<![A-Za-z])k?m[23](?![A-Za-z0-9])/g,
  // Scope / category / table numbering: one or two digits, never a number that carries a unit.
  new RegExp(
    String.raw`\b(?:Scopes?|Categor(?:y|ies)|Cat\.?|Tiers?|Articles?|Parts?|Appendix|Annex|Sections?|Chapters?|Tables?|Figures?|Phases?|Levels?)\s?\d{1,2}(?:\.\d{1,2})*(?!\d|,\d{3})${NOT_UNIT}(?:\s?(?:[,/&+–-]|and|or|to)\s?\d{1,2}(?!\d|,\d{3}|\.\d)${NOT_UNIT})*`,
    'gi',
  ),
  new RegExp(
    String.raw`(?:范围|范畴|类别|附录|附件|表|图|等级|条款)\s?(?:\d{1,2}|[一二三四五六七八九十]{1,3})(?!\d|,\d{3}|\.\d)${NOT_UNIT}(?:\s?[、,/和及与至或-]\s?\d{1,2}(?!\d|,\d{3}|\.\d)${NOT_UNIT})*`,
    'g',
  ),
  /第\s?(?:\d{1,2}|[零〇一二三四五六七八九十百]{1,4})(?!\d)\s?(?:部分|季度|阶段|条|章|节|类|项|款|页|步|期|次|届|号|个|名|位|版|轮|批|大|方)?/g,
  // Set phrases built from numeral characters.
  /十[一二三四五]五|一带一路|万一|千万(?=[不别要勿])|千方百计|万无一失|一五一十|四面八方|五花八门|七上八下|九牛一毛|三三两两|千千万万|十分(?!之)|一一/g,
]

const LIST_MARKER = /^[ \t>*-]*(?:\d{1,2}[.)、]|[（(]\d{1,2}[)）])(?=\s)/gm

// ─── Normalisation ─────────────────────────────────────────────────────────

/** Full-width digits and punctuation → ASCII, one character for one (offsets stay valid). */
function toAscii(s: string): string {
  return s
    .replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xff10 + 48))
    .replace(/，/g, ',')
    .replace(/．/g, '.')
    .replace(/％/g, '%')
    .replace(/￥/g, '¥')
    .replace(/：/g, ':')
}

const blank = (m: string) => ' '.repeat(m.length)

/** Replace every identifier with spaces of the same length, so offsets stay valid. */
function maskIdentifiers(text: string): string {
  let out = text
  for (const re of [...IDENTIFIER_PATTERNS, LIST_MARKER]) out = out.replace(re, blank)
  return out
}

/** Magnitude for comparison: sign dropped ("fell 3.2%" for a change of -3.2), float noise removed. */
const norm12 = (n: number) => Number(Math.abs(n).toPrecision(12))

// ─── Dates ─────────────────────────────────────────────────────────────────

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
}
const MONTH = String.raw`(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?`
const monthOf = (name: string) => MONTHS[name.slice(0, 3).toLowerCase()] ?? 0

const ISO_DATE =
  /(?<![\d.])(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?(?![\d-])/g

interface DateParts {
  y?: number
  m?: number
  d?: number
  hm?: string
}

const isoParts = (m: RegExpMatchArray): DateParts => ({
  y: Number(m[1]),
  m: Number(m[2]),
  d: Number(m[3]),
  ...(m[4] ? { hm: `${m[4]}:${m[5]}` } : {}),
})

/** Date expressions of a text, with what each one states. */
const DATE_FORMS: Array<{ re: RegExp; parts(m: RegExpMatchArray): DateParts }> = [
  { re: ISO_DATE, parts: isoParts },
  {
    re: /(?<![\d.])(\d{4})[/.](\d{1,2})[/.](\d{1,2})(?![\d/.]\d)/g,
    parts: (m) => ({ y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) }),
  },
  {
    re: /(?<!\d)(\d{4})\s?年\s?(\d{1,2})\s?月(?:\s?(\d{1,2})\s?[日号])?/g,
    parts: (m) => ({ y: Number(m[1]), m: Number(m[2]), ...(m[3] ? { d: Number(m[3]) } : {}) }),
  },
  { re: /(?<!\d)(\d{1,2})\s?月\s?(\d{1,2})\s?[日号]/g, parts: (m) => ({ m: Number(m[1]), d: Number(m[2]) }) },
  {
    re: new RegExp(
      String.raw`(?<![\d.,])(\d{1,2})(?:st|nd|rd|th)?\s(?:of\s)?${MONTH}(?![A-Za-z])(?:,?\s(\d{4})(?!\d))?`,
      'gi',
    ),
    parts: (m) => ({ d: Number(m[1]), m: monthOf(m[2] ?? ''), ...(m[3] ? { y: Number(m[3]) } : {}) }),
  },
  {
    re: new RegExp(
      String.raw`(?<![A-Za-z])${MONTH}\s(\d{1,2})(?:st|nd|rd|th)?(?![\d.,]\d|\d)(?:,?\s(\d{4})(?!\d))?`,
      'gi',
    ),
    parts: (m) => ({ m: monthOf(m[1] ?? ''), d: Number(m[2]), ...(m[3] ? { y: Number(m[3]) } : {}) }),
  },
  {
    re: new RegExp(String.raw`(?<![A-Za-z])${MONTH}\s(\d{4})(?!\d)`, 'gi'),
    parts: (m) => ({ m: monthOf(m[1] ?? ''), y: Number(m[2]) }),
  },
  {
    re: /(?<![\d:])(\d{1,2}):(\d{2})(?::\d{2})?(?![\d:])/g,
    parts: (m) => ({ hm: `${(m[1] ?? '').padStart(2, '0')}:${m[2]}` }),
  },
]

/** The ISO dates (and timestamps) of the given strings. */
function sourceDates(dates: Iterable<string | null | undefined>): DateParts[] {
  const out: DateParts[] = []
  for (const s of dates) {
    if (!s) continue
    for (const m of toAscii(s).matchAll(ISO_DATE)) out.push(isoParts(m))
  }
  return out
}

function confirmed(stated: DateParts, known: DateParts[]): boolean {
  return known.some(
    (k) =>
      (stated.y === undefined || stated.y === k.y) &&
      (stated.m === undefined || stated.m === k.m) &&
      (stated.d === undefined || stated.d === k.d) &&
      (stated.hm === undefined || stated.hm === k.hm),
  )
}

/** Blank out the date expressions a source date confirms; an unconfirmed date stays and is checked as numbers. */
function maskConfirmedDates(text: string, known: DateParts[]): string {
  if (known.length === 0) return text
  let out = text
  for (const form of DATE_FORMS) {
    out = out.replace(form.re, (...args: unknown[]) => {
      const m = args.slice(0, -2) as string[]
      const whole = m[0] ?? ''
      return confirmed(form.parts(m as unknown as RegExpMatchArray), known) ? blank(whole) : whole
    })
  }
  return out
}

// ─── Chinese numerals ──────────────────────────────────────────────────────

const ZH_DIGITS: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
}
const ZH_SMALL_UNITS: Record<string, number> = { 十: 10, 百: 100, 千: 1000 }
const ZH_DIGIT_CLASS = '零〇一二两三四五六七八九'
const ZH_NUM_CLASS = `${ZH_DIGIT_CLASS}十百千万亿`
const isZhDigit = (ch: string) => ZH_DIGITS[ch] !== undefined

/** 三千二百零五 → 3205 (below 万). Null when the characters do not form a number. */
function parseZhSection(s: string): number | null {
  let total = 0
  let pending: number | null = null
  let lastUnit = Infinity
  for (const ch of s) {
    const digit = ZH_DIGITS[ch]
    if (digit !== undefined) {
      if (pending !== null && pending !== 0) return null
      pending = digit
      continue
    }
    const unit = ZH_SMALL_UNITS[ch]
    if (unit === undefined || unit >= lastUnit || pending === 0) return null
    // A leading 十 is 10 (十二 = 12); 百 and 千 need a digit in front.
    if (pending === null && !(unit === 10 && total === 0)) return null
    total += (pending ?? 1) * unit
    pending = null
    lastUnit = unit
  }
  return total + (pending ?? 0)
}

/** The integer a run of Chinese numeral characters denotes, or null when it is not a well-formed number. */
export function parseChineseInteger(s: string): number | null {
  if (!s) return null
  // Digit by digit, as years are written: 二〇二六.
  if (Array.from(s).every(isZhDigit))
    return Number(
      Array.from(s)
        .map((ch) => ZH_DIGITS[ch])
        .join(''),
    )
  let rest = s
  let total = 0
  for (const [mark, scale] of [
    ['亿', 1e8],
    ['万', 1e4],
  ] as const) {
    const at = rest.indexOf(mark)
    if (at < 0) continue
    if (rest.indexOf(mark, at + 1) >= 0) return null
    const head = parseZhSection(rest.slice(0, at))
    if (head === null || head === 0) return null
    total += head * scale
    rest = rest.slice(at + 1)
  }
  const tail = parseZhSection(rest)
  return tail === null ? null : total + tail
}

const ZH_NUMERAL = new RegExp(
  `(百分之)?([${ZH_NUM_CLASS}]+)(?:点([${ZH_DIGIT_CLASS}]+)([万亿])?)?(?:分之([${ZH_NUM_CLASS}]+))?(成)?`,
  'g',
)

// ─── Extraction ────────────────────────────────────────────────────────────

const NUMERAL = /\d(?:\d|,(?=\d{3}(?!\d)))*(?:\.\d+)?/g
/** 千 and 百 scale a number unless they start a unit (千克, 千瓦时, 百分点). */
const MAGNITUDE_AFTER =
  /^\s?(千万|百万|十万|万亿|万|亿|千(?![克瓦米焦帕卡伏安赫])|百(?!分)|thousand|million|billion|trillion|bn|mn|k|K|M)(?![A-Za-z])/
const MAGNITUDES: Record<string, number> = {
  千万: 1e7,
  百万: 1e6,
  十万: 1e5,
  万亿: 1e12,
  万: 1e4,
  亿: 1e8,
  千: 1e3,
  百: 1e2,
  thousand: 1e3,
  k: 1e3,
  K: 1e3,
  million: 1e6,
  mn: 1e6,
  M: 1e6,
  billion: 1e9,
  bn: 1e9,
  trillion: 1e12,
}

export interface NumeralHit {
  /** The numeral as written (with its percent sign or magnitude word). */
  text: string
  /** The number written; NaN when it looks numeric but cannot be parsed. */
  value: number
  /** With the magnitude applied ("27.4 万" → 274000), when there is one. */
  scaled?: number
  percent: boolean
  /** Written as a fraction (三分之一): may also match a stored percentage. */
  fraction?: boolean
  /** A unit, magnitude or currency belongs to it: never a bare count. */
  measured: boolean
  start: number
  end: number
}

/**
 * Every checked numeral of the text, with offsets into the original string.
 * `dates` (ISO) confirm date expressions, which are then not numerals.
 */
export function extractNumerals(text: string, dates: Iterable<string | null | undefined> = []): NumeralHit[] {
  const ascii = toAscii(text)
  const masked = maskIdentifiers(maskConfirmedDates(ascii, sourceDates(dates)))
  const hits: NumeralHit[] = []

  for (const m of masked.matchAll(NUMERAL)) {
    const start = m.index
    let end = start + m[0].length
    const value = Number(m[0].replace(/,/g, ''))
    if (!Number.isFinite(value)) continue
    // Units are read from the unmasked text: "tCO2e" is blanked as an identifier.
    const after = ascii.slice(end, end + 24)
    const magnitude = MAGNITUDE_AFTER.exec(after)
    const pct = magnitude ? null : PERCENT_AFTER.exec(after)
    const measured =
      Boolean(magnitude || pct) ||
      UNIT_AFTER.test(after) ||
      CURRENCY_BEFORE.test(ascii.slice(Math.max(0, start - 5), start))
    let scaled: number | undefined
    if (magnitude) {
      scaled = value * (MAGNITUDES[magnitude[1] ?? ''] ?? 1)
      end += magnitude[0].length
    } else if (pct && /[%‰]$/.test(pct[0])) end += pct[0].length
    hits.push({
      text: text.slice(start, end),
      value,
      ...(scaled !== undefined ? { scaled } : {}),
      percent: Boolean(pct),
      measured,
      start,
      end,
    })
  }

  // Characters a digit numeral already claimed (its magnitude word) are not read again.
  const digitHits = [...hits]
  const taken = (i: number) => digitHits.some((h) => i >= h.start && i < h.end)
  for (const m of masked.matchAll(ZH_NUMERAL)) {
    const [whole, pctPrefix, body = '', decimals, decimalScale, numerator, cheng] = m
    const start = m.index
    const end = start + whole.length
    if (taken(start)) continue
    const push = (value: number, to: number, extra: Partial<NumeralHit>) =>
      hits.push({ text: text.slice(start, to), value, percent: false, measured: true, start, end: to, ...extra })

    if (numerator !== undefined) {
      // 三分之一: `body` is the denominator.
      const den = parseChineseInteger(body)
      const num = parseChineseInteger(numerator)
      push(den && num !== null ? num / den : NaN, end, { fraction: true })
      continue
    }
    let value = parseChineseInteger(body)
    if (value !== null && decimals) {
      value += Number(
        `0.${Array.from(decimals)
          .map((ch) => ZH_DIGITS[ch])
          .join('')}`,
      )
      if (decimalScale) value *= decimalScale === '亿' ? 1e8 : 1e4
    }
    if (pctPrefix) {
      push(value ?? NaN, end, { percent: true })
      continue
    }
    if (cheng && value !== null && value <= 10) {
      // 三成 = 30%.
      push(value * 10, end, { percent: true })
      continue
    }
    const bodyEnd = end - (cheng ? 1 : 0)
    const unitFollows = UNIT_AFTER.test(ascii.slice(bodyEnd, bodyEnd + 12))
    if (body.length === 1 && !decimals) {
      // A lone 百 / 千 / 万 / 亿 is a word, not a figure; a lone digit is a count unless a unit follows.
      if (value !== null && value <= 10 && unitFollows) push(value, bodyEnd, {})
      continue
    }
    // Two bare digits are an approximation ("三四个"), not a number.
    if (body.length === 2 && !decimals && Array.from(body).every((ch) => isZhDigit(ch) && !'零〇'.includes(ch)))
      continue
    push(value ?? NaN, bodyEnd, { measured: unitFollows })
  }
  return hits.sort((a, b) => a.start - b.start)
}

// ─── Sources ───────────────────────────────────────────────────────────────

/**
 * The numbers the given prose may lend to an answer: its digit numerals and
 * Chinese numerals, without identifiers and ISO dates.
 */
export function allowedNumbers(sources: Iterable<string | null | undefined>): Set<number> {
  const allowed = new Set<number>()
  for (const s of sources) {
    if (!s) continue
    for (const h of extractNumerals(toAscii(s).replace(ISO_DATE, blank))) {
      if (!Number.isFinite(h.value)) continue
      allowed.add(norm12(h.value))
      if (h.scaled !== undefined) allowed.add(norm12(h.scaled))
    }
  }
  return allowed
}

/** What a tool result contributes to the check (see the file header). */
export interface NumeralFacts {
  values: number[]
  texts: string[]
  dates: string[]
}

/** Fields that are never figures: identifiers, links, hashes, sizes, versions. */
const NON_FACT_KEY = /(?:^|_)(?:id|ids|cite|href|url|hash|bytes|key|version|token)$|^open(?:_|$)|^request/i
/** Free text whose own figures an answer may repeat. */
const PROSE_KEYS = new Set([
  'narrative',
  'contributor_comment',
  'comment',
  'headline',
  'detail',
  'note',
  'superseded_reason',
])
const NUMERIC_STRING = /^[-+]?\d[\d,]*(?:\.\d+)?$/
const DATE_STRING = /^\d{4}-\d{2}-\d{2}(?:$|[T ])/

/**
 * The typed facts of a tool result. Numbers and numeric strings are values,
 * ISO dates are dates, a few named prose fields are text; everything under an
 * identifier-like key, and every other string, is ignored.
 */
export function collectFacts(data: unknown, into: NumeralFacts = { values: [], texts: [], dates: [] }): NumeralFacts {
  const walk = (node: unknown, key: string): void => {
    if (node === null || node === undefined) return
    if (Array.isArray(node)) {
      for (const item of node) walk(item, key)
      return
    }
    if (typeof node === 'object') {
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) if (!NON_FACT_KEY.test(k)) walk(v, k)
      return
    }
    if (typeof node === 'number') {
      if (Number.isFinite(node)) into.values.push(node)
      return
    }
    if (typeof node !== 'string') return
    const s = node.trim()
    if (DATE_STRING.test(s)) into.dates.push(s)
    else if (NUMERIC_STRING.test(s)) into.values.push(Number(s.replace(/,/g, '')))
    else if (PROSE_KEYS.has(key)) into.texts.push(node)
  }
  walk(data, '')
  return into
}

// ─── Check ─────────────────────────────────────────────────────────────────

const SMALL_COUNT_MAX = 10

function matches(hit: NumeralHit, allowed: Set<number>): boolean {
  if (!Number.isFinite(hit.value)) return false
  if (allowed.has(norm12(hit.value))) return true
  if (hit.scaled !== undefined && allowed.has(norm12(hit.scaled))) return true
  if (hit.percent) {
    // A stored ratio 0.125 may be written as 12.5%; a whole number above 1 is not a ratio.
    const ratio = norm12(hit.value / 100)
    return allowed.has(ratio) && (ratio <= 1 || !Number.isInteger(ratio))
  }
  // A stored percentage may be written as a fraction (四分之一 for 25).
  if (hit.fraction) return allowed.has(norm12(hit.value * 100))
  return !hit.measured && Number.isInteger(hit.value) && hit.value >= 0 && hit.value <= SMALL_COUNT_MAX
}

export interface NumeralCheckOptions {
  /** ISO dates / timestamps that confirm dates in the text (and nothing else). */
  dates?: Iterable<string | null | undefined>
}

/**
 * Check `text` against the numbers it may use. `sources` is prose whose
 * numerals are legitimate (the user's own text, a narrative a tool returned);
 * `values` are typed numbers; `opts.dates` confirm dates.
 */
export function checkNumerals(
  text: string,
  sources: Iterable<string | null | undefined>,
  values: Iterable<number | null | undefined> = [],
  opts: NumeralCheckOptions = {},
): AiNumeralCheck {
  const prose = [...sources]
  const allowed = allowedNumbers(prose)
  for (const v of values) if (typeof v === 'number' && Number.isFinite(v)) allowed.add(norm12(v))
  const unverified: AiUnverifiedNumeral[] = extractNumerals(text, [...(opts.dates ?? []), ...prose])
    .filter((h) => !matches(h, allowed))
    .map((h) => ({ text: h.text, start: h.start, end: h.end }))
  return { verified: unverified.length === 0, unverified }
}
