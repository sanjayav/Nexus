/**
 * Language-mix gate: English strings carry no Chinese, Chinese strings carry
 * no English prose. Scans every string the product ships: SPA locale files
 * (discovered by glob), the server message and report dictionaries, system
 * role names and the framework catalogue. Rules and the reviewed word list
 * are in src/i18n/languageMix.ts; single-string exceptions in
 * language-mix.allowlist.ts.
 *
 * It also checks that every translation key written literally in the source
 * exists, because a missing key renders as the raw key in both languages.
 */
import { describe, it, expect } from 'vitest'
import enRoot from '../../i18n/en.json'
import zhRoot from '../../i18n/zh.json'
import { hasCjk, isLatinWord, LATIN_ALLOWED, latinWordsIn } from '../../i18n/languageMix'
import { zhLeaves, type ZhLeaf } from '../../i18n/zhTerminology'
import { EN_MAY_CONTAIN_CJK, ZH_MAY_CONTAIN_LATIN, type MixAllow } from './language-mix.allowlist'
import { MESSAGES } from '../../../server/i18n/messages'
import { REPORT_STRINGS_EN, REPORT_STRINGS_ZH } from '../../../server/reports/i18n'
import { SYSTEM_ROLES } from '../../../shared/access'
import { FRAMEWORKS } from '../../lib/frameworks'

type Dict = Record<string, unknown>
const enAreas = import.meta.glob<{ default: Dict }>('../../i18n/locales/en/*.json', { eager: true })
const zhAreas = import.meta.glob<{ default: Dict }>('../../i18n/locales/zh/*.json', { eager: true })
const sources = import.meta.glob<string>(
  ['../../**/*.{ts,tsx}', '!../../**/*.test.{ts,tsx}', '!../../test/**', '!../../**/__tests__/**'],
  { eager: true, query: '?raw', import: 'default' },
)

function collect(lng: 'en' | 'zh'): ZhLeaf[] {
  const root = lng === 'en' ? enRoot : zhRoot
  const leaves = zhLeaves(root, '').map((l) => ({ ...l, path: `${lng}.json:${l.path}` }))
  for (const [file, mod] of Object.entries(lng === 'en' ? enAreas : zhAreas)) {
    const name = file.split('/').pop()!
    leaves.push(...zhLeaves(mod.default, '').map((l) => ({ ...l, path: `${lng}/${name}:${l.path}` })))
  }
  for (const [k, v] of Object.entries(MESSAGES[lng])) leaves.push({ path: `server/i18n/messages.ts:${k}`, text: v })
  const report = lng === 'en' ? REPORT_STRINGS_EN : REPORT_STRINGS_ZH
  for (const [k, v] of Object.entries(report)) leaves.push({ path: `server/reports/i18n.ts:${k}`, text: v })
  for (const [slug, role] of Object.entries(SYSTEM_ROLES)) {
    leaves.push({ path: `shared/access/roles.ts:${slug}`, text: lng === 'en' ? role.name : role.nameZh })
  }
  for (const f of FRAMEWORKS) {
    const fields =
      lng === 'en'
        ? ({ name: f.name, body: f.body, description: f.description, version: f.version } as const)
        : ({ name: f.nameZh, body: f.bodyZh, description: f.descriptionZh, version: f.versionZh } as const)
    for (const [k, v] of Object.entries(fields)) {
      if (v) leaves.push({ path: `src/lib/frameworks.ts:${f.id}.${k}`, text: v })
    }
  }
  return leaves
}

const matches = (a: MixAllow, path: string) => (typeof a.path === 'string' ? a.path === path : a.path.test(path))
const allowed = (list: MixAllow[], path: string) => list.some((a) => matches(a, path))

const en = collect('en')
const zh = collect('zh')

describe('language-mix gate', () => {
  it('scans the whole shipped surface in both languages', () => {
    expect(en.length).toBeGreaterThan(6000)
    expect(zh.length).toBeGreaterThan(6000)
  })

  it('English strings contain no Chinese', () => {
    const hits = en.filter((l) => hasCjk(l.text) && !allowed(EN_MAY_CONTAIN_CJK, l.path))
    expect(hits.map((l) => `${l.path}: ${l.text}`)).toEqual([])
  })

  it('Chinese strings contain no English prose', () => {
    const hits = zh
      .filter((l) => !allowed(ZH_MAY_CONTAIN_LATIN, l.path))
      .map((l) => ({ ...l, words: latinWordsIn(l.text) }))
      .filter((l) => l.words.length > 0)
    expect(hits.map((l) => `${l.path}: [${l.words.join(', ')}] ${l.text}`)).toEqual([])
  })

  it('every Chinese string is translated (it contains Chinese, or only identifiers and symbols)', () => {
    const untranslated = zh.filter(
      (l) =>
        !/[\u3400-\u9fff]/.test(l.text) && !allowed(ZH_MAY_CONTAIN_LATIN, l.path) && latinWordsIn(l.text).length > 0,
    )
    expect(untranslated.map((l) => `${l.path}: ${l.text}`)).toEqual([])
  })

  it('keeps the exception lists honest', () => {
    for (const a of [...EN_MAY_CONTAIN_CJK, ...ZH_MAY_CONTAIN_LATIN]) expect(a.why.length).toBeGreaterThan(20)
    const staleEn = EN_MAY_CONTAIN_CJK.filter((a) => !en.some((l) => matches(a, l.path) && hasCjk(l.text)))
    expect(staleEn.map((a) => String(a.path))).toEqual([])
    const staleZh = ZH_MAY_CONTAIN_LATIN.filter(
      (a) => !zh.some((l) => matches(a, l.path) && /[A-Za-z]{2}/.test(l.text)),
    )
    expect(staleZh.map((a) => String(a.path))).toEqual([])
    // A listed word must be one the rule would otherwise flag, and must still be in use.
    const words = LATIN_ALLOWED.flatMap((g) => g.words)
    expect(new Set(words).size).toBe(words.length)
    expect(words.filter((w) => !isLatinWord(w))).toEqual([])
    const zhText = zh.map((l) => l.text).join('\n')
    expect(words.filter((w) => !zhText.includes(w))).toEqual([])
    for (const g of LATIN_ALLOWED) expect(g.why.length).toBeGreaterThan(20)
  })
})

describe('translation keys', () => {
  const keys = new Set<string>()
  for (const l of en) {
    const m = /^en(?:\/([A-Za-z0-9]+)\.json|\.json):(.+)$/.exec(l.path)
    if (m) keys.add((m[1] ? `${m[1]}.` : '') + m[2].replace(/\[\d+\]$/, ''))
  }
  const areas = new Set([...keys].map((k) => k.split('.')[0]))
  const exists = (k: string) => keys.has(k) || keys.has(`${k}_other`) || keys.has(`${k}_one`)

  it('every literal t() key in the source exists in the English dictionary', () => {
    const CALL = /(?<![A-Za-z0-9_.])(?:t|i18n\.t|i18next\.t)\(\s*'([A-Za-z0-9_]+(?:\.[A-Za-z0-9_-]+)+)'\s*([,)])/g
    const missing: string[] = []
    let calls = 0
    for (const [file, code] of Object.entries(sources)) {
      for (const m of code.matchAll(CALL)) {
        const key = m[1]
        if (!areas.has(key.split('.')[0])) continue
        calls++
        if (exists(key)) continue
        // A call that names its own fallback text is not a missing key.
        const rest = code.slice(m.index, code.indexOf('\n', m.index) + 1 || undefined)
        if (m[2] === ',' && /defaultValue|returnObjects/.test(rest)) continue
        // Usage examples inside comments.
        const lineStart = code.lastIndexOf('\n', m.index) + 1
        if (/^\s*(\*|\/\/)/.test(code.slice(lineStart, m.index))) continue
        missing.push(`${file.replace('../../', 'src/')}: ${key}`)
      }
    }
    expect(calls).toBeGreaterThan(3000)
    expect(missing).toEqual([])
  })
})
