/**
 * Demo-content guard. Every demo workspace is a fictional Aeiforo entity
 * (db/seeds/demo/brand.ts) and no sample content may name a real company.
 * This scans the seeds, the app (locale files, fixtures, placeholders,
 * prompts, email and report templates), the tests, the e2e specs, the scripts
 * and the README, and fails on:
 *
 *   - a retired demo name (the organisations the demo used to be called);
 *   - a real company, auditor, utility, industrial estate or listed-company
 *     code that was found in sample content and removed.
 *
 * Standards bodies, regulators, exchanges, frameworks and emission-factor
 * publishers (GRI, ISSB, HKEX, MEE, IPCC, DEFRA, TGO/EGAT …) are not demo
 * content and are not listed. Connector and infrastructure products the code
 * integrates with (SAP, Workday, Alibaba Cloud SMS …) are not sample content.
 *
 * To add a name found later: put it in the list it belongs to. To keep a
 * legitimate mention: add the file to EXEMPT with the reason.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CN_DEMO, CN_ENTITIES, GLOBAL_DEMO, GLOBAL_ENTITIES, TRIAL_DEMO } from '../../../db/seeds/demo/brand'
import { RETIRED_PATTERN, RULES } from '../../../db/seeds/demo/rebrand'

const ROOT = join(__dirname, '..', '..', '..')

interface Banned {
  id: string
  pattern: RegExp
}

/** Names the demo organisations, their units, sites and sign-in domains used to carry. */
const RETIRED_DEMO_NAMES: Banned[] = [
  { id: 'Nexus Demo Workspace', pattern: /Nexus Demo Workspace/i },
  { id: 'nexus-demo (slug)', pattern: /nexus-demo(?![\w])/ },
  { id: 'Demo Chemicals', pattern: /Demo Chemicals/i },
  { id: '绿源', pattern: /绿源/ },
  { id: 'Lvyuan', pattern: /lvyuan/i },
  { id: 'Brightwater', pattern: /brightwater/i },
  { id: 'Kestrel', pattern: /kestrel/i },
]

/** Real organisations and places found in sample content, and removed. */
const REAL_NAMES: Banned[] = [
  { id: 'PTT / PTTGC', pattern: /\bPTT(GC)?\b|PTT Global Chemical|GC Group/ },
  { id: 'Map Ta Phut (industrial estate)', pattern: /Map Ta Phut/i },
  { id: 'Rayong', pattern: /Rayong/i },
  { id: 'Jurong Island', pattern: /Jurong/i },
  { id: 'Thai Polyethylene', pattern: /Thai Polyethylene/i },
  { id: 'HMC Polymers', pattern: /HMC Polymers/i },
  { id: 'Nava Nakorn (industrial estate)', pattern: /Nava Nakorn/i },
  { id: '国网 (State Grid)', pattern: /国网|国家电网|State Grid/ },
  { id: 'LRQA', pattern: /\bLRQA\b/ },
  { id: 'Deloitte', pattern: /Deloitte|德勤/ },
  { id: 'EY', pattern: /\bEY\b|Ernst\s*&\s*Young|安永/ },
  { id: 'Acme Steel', pattern: /Acme Steel/i },
  { id: 'United Airlines', pattern: /United Airlines/i },
  { id: 'Office Depot', pattern: /Office Depot/i },
  { id: 'British Gas', pattern: /British Gas/i },
  { id: 'ENGIE', pattern: /\bENGIE\b/i },
]

/** Stock codes of real listed companies that stood in sample content (seeds and UI hints only). */
const REAL_CODES: Banned[] = [
  { id: '601888 (a listed company)', pattern: /\b601888\b/ },
  { id: '02888 (a listed company)', pattern: /\b02888\b/ },
  { id: '600519 (a listed company)', pattern: /\b600519\b/ },
]

const SCAN_DIRS = ['db/seeds', 'src', 'e2e', 'server', 'api', 'shared', 'scripts', 'public', '.github']
const SCAN_FILES = ['README.md', 'index.html', '.env.local.example', 'package.json']
const TEXT = /\.(ts|tsx|js|mjs|cjs|json|md|html|css|svg|sql|yml|yaml|txt|py|example)$/

/** Files that must name the retired or real names, and why. */
const EXEMPT: Record<string, string> = {
  'db/seeds/demo/rebrand.ts': 'the rename rules: retired name → Aeiforo name',
  'src/test/node/demo-brand-guard.test.ts': 'this list',
  'src/test/node/demo-rebrand.integration.test.ts': 'builds a database under the retired names to prove the rename',
}
/** Validator tests check real code formats; they are not sample content. */
const CODE_EXEMPT = /^src\/test\/|\.test\.tsx?$/

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.git')) continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (TEXT.test(name)) out.push(p)
  }
  return out
}

const files = [...SCAN_DIRS.flatMap((d) => walk(join(ROOT, d))), ...SCAN_FILES.map((f) => join(ROOT, f))]
  .map((abs) => ({ abs, rel: relative(ROOT, abs).split(sep).join('/') }))
  .filter((f) => !(f.rel in EXEMPT))

function hits(list: Banned[], only?: (rel: string) => boolean): string[] {
  const out: string[] = []
  for (const f of files) {
    if (only && !only(f.rel)) continue
    const lines = readFileSync(f.abs, 'utf8').split('\n')
    lines.forEach((line, i) => {
      for (const b of list)
        if (b.pattern.test(line)) out.push(`${f.rel}:${i + 1}  [${b.id}]  ${line.trim().slice(0, 120)}`)
    })
  }
  return out
}

describe('demo content names only Aeiforo', () => {
  it('scans the seeds, the app, the tests and the docs', () => {
    expect(files.length).toBeGreaterThan(1000)
    for (const must of [
      'db/seeds/demo/global-org.ts',
      'db/seeds/demo/cn-org.ts',
      'src/i18n/locales/zh/setup.json',
      'README.md',
    ])
      expect(files.some((f) => f.rel === must)).toBe(true)
    for (const exempt of Object.keys(EXEMPT)) expect(statSync(join(ROOT, exempt)).isFile()).toBe(true)
  })

  it('no retired demo name is left anywhere', () => {
    expect(hits(RETIRED_DEMO_NAMES)).toEqual([])
  })

  it('no real company, auditor, utility or industrial estate is named in sample content', () => {
    expect(hits(REAL_NAMES)).toEqual([])
  })

  it('no real listed-company code stands in for an example', () => {
    expect(hits(REAL_CODES, (rel) => !CODE_EXEMPT.test(rel))).toEqual([])
  })

  it('every demo organisation, unit and sign-in domain carries the Aeiforo name', () => {
    const names = [
      GLOBAL_DEMO.name,
      GLOBAL_DEMO.legalName,
      GLOBAL_DEMO.nameZh,
      GLOBAL_DEMO.legalNameZh,
      CN_DEMO.name,
      CN_DEMO.legalName,
      CN_DEMO.nameZh,
      CN_DEMO.legalNameZh,
      TRIAL_DEMO.active.name,
      TRIAL_DEMO.expired.name,
      ...GLOBAL_ENTITIES.map((e) => e.name),
      ...CN_ENTITIES.filter((e) => e.type !== 'plant').map((e) => e.name),
    ]
    expect(names.filter((n) => !n.includes('Aeiforo'))).toEqual([])
    for (const id of [GLOBAL_DEMO.slug, CN_DEMO.slug, CN_DEMO.domain, TRIAL_DEMO.active.slug, TRIAL_DEMO.expired.slug])
      expect(id).toMatch(/^aeiforo/)
    for (const email of [TRIAL_DEMO.active.email, TRIAL_DEMO.expired.email])
      expect(email).toMatch(/@aeiforo-[a-z]+\.example$/)
  })

  it('the rename rules never produce a retired name (a second pass changes nothing)', () => {
    // Postgres ARE → JS: word boundaries are the only syntax that differs in these rules.
    const js = (re: string, flags = 'g') => new RegExp(re.replace(/\\m|\\M/g, '\\b'), flags)
    const retired = js(RETIRED_PATTERN, '')
    const apply = (s: string) => RULES.reduce((v, r) => v.replace(js(r.from), r.to.replace(/\\(\d)/g, '$$$1')), s)
    const samples = [
      'Nexus Demo Workspace Ltd',
      'Demo Chemicals International (SG)',
      'Rayong Aromatics Complex · Map Ta Phut Olefins Plant · Jurong Island Terminal',
      'PTT Global Chemical PCL, PTTGC and the PTT legacy sheet',
      '本报告涵盖绿源控股集团及其二级单位；绿源新材料（四川宜宾）；wang.jing@lvyuan.example',
      '620,000 MWh 国网计量电量 × 0.5703',
      'trial@brightwater.example · Brightwater Foods · expired@kestrel.example · Kestrel Logistics',
    ]
    for (const s of samples) {
      const once = apply(s)
      expect(once).not.toMatch(retired)
      expect(apply(once)).toBe(once)
    }
    expect(apply('本报告涵盖绿源控股集团及其二级单位')).toBe(`本报告涵盖 ${CN_DEMO.nameZh}及其二级单位`)
    expect(apply('绿源新材料（四川宜宾）')).toBe('Aeiforo 新材料（四川宜宾）')
  })
})
