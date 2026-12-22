/**
 * Simplified Chinese → Traditional Chinese (Hong Kong) for HKEX filings.
 *
 * A+H issuers file the same ESG report on the mainland exchange in 简体 and on
 * HKEX in 繁體. Character conversion alone is not enough: HKEX copy uses Hong
 * Kong terms (持份者, 管治, 鑒證) and corner quotes. So the pipeline is:
 *
 *   1. OpenCC `cn → hk` (characters + OpenCC's HK phrase table);
 *   2. HANT_HK_TERMS, longest phrase first (HKEX ESG Reporting Code wording);
 *   3. mainland quotes “”‘’ → 「」『』.
 *
 * Isomorphic and pure. Report exports (server/reports/pdf.tsx, _reportDocx.ts,
 * iXBRL labels) call `toHantHK` / `toHantHKDeep` on the frozen snapshot text.
 * The OpenCC dictionaries (~1 MB) load on first use, so importing this module
 * costs nothing until a 繁體 export is requested.
 *
 * Output still needs a native HK reviewer before filing; this removes the
 * mechanical work, not the review.
 */
import type { ConverterFunction } from 'opencc-js/cn2t'

/**
 * Hong Kong ESG terms applied AFTER OpenCC (so keys are already Traditional).
 * Sources: HKEX Main Board Listing Rules Appendix C2 (環境、社會及管治報告守則)
 * Chinese text; HKICPA 鑒證 terminology.
 */
export const HANT_HK_TERMS: ReadonlyArray<readonly [from: string, to: string]> = [
  ['利益相關方', '持份者'],
  ['利益相關者', '持份者'],
  ['公司治理', '企業管治'],
  ['治理', '管治'],
  ['遵守或解釋', '不遵守就解釋'],
  ['佐證材料', '證明文件'],
  ['鑑證', '鑒證'],
  ['温室', '溫室'],
  ['發佈', '發布'],
  ['信息披露', '資料披露'],
  ['信息', '資訊'],
  ['會計年度', '財政年度'],
]

const QUOTES: ReadonlyArray<readonly [string, string]> = [
  ['“', '「'],
  ['”', '」'],
  ['‘', '『'],
  ['’', '』'],
]

let converter: ConverterFunction | null = null
let loading: Promise<ConverterFunction> | null = null

async function load(): Promise<ConverterFunction> {
  if (converter) return converter
  if (!loading) {
    loading = import('opencc-js/cn2t').then((m) => {
      converter = m.Converter({ from: 'cn', to: 'hk' })
      return converter
    })
  }
  return loading
}

const ORDERED_TERMS = [...HANT_HK_TERMS].sort((a, b) => b[0].length - a[0].length)

function applyTerms(text: string): string {
  // Single left-to-right pass so a replacement is never re-matched by a
  // shorter rule (管治 must not become 管管治).
  let out = ''
  let i = 0
  outer: while (i < text.length) {
    for (const [from, to] of ORDERED_TERMS) {
      if (text.startsWith(from, i)) {
        out += to
        i += from.length
        continue outer
      }
    }
    out += text.charAt(i)
    i += 1
  }
  for (const [from, to] of QUOTES) out = out.split(from).join(to)
  return out
}

/** Convert with an already-loaded converter (call `prepareHantHK()` first). */
export function toHantHKSync(text: string): string {
  if (!converter) throw new Error('toHantHKSync: call await prepareHantHK() first')
  return text ? applyTerms(converter(text)) : text
}

/** Load the OpenCC dictionaries once; later calls resolve immediately. */
export async function prepareHantHK(): Promise<void> {
  await load()
}

/** Simplified → Traditional (Hong Kong), with HKEX terms and corner quotes. */
export async function toHantHK(text: string): Promise<string> {
  await load()
  return toHantHKSync(text)
}

/**
 * Convert every string inside a JSON-like value (objects, arrays). Keys,
 * numbers, booleans and null are left untouched, so a frozen report snapshot
 * keeps its ids, values and hashes; only human text changes.
 */
export async function toHantHKDeep<T>(value: T): Promise<T> {
  await load()
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return toHantHKSync(v)
    if (Array.isArray(v)) return v.map(walk)
    if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
      const out: Record<string, unknown> = {}
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = walk(x)
      return out
    }
    return v
  }
  return walk(value) as T
}
