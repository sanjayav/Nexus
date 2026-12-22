/**
 * Chinese terminology and typography gate. Scans every zh string the product
 * ships — SPA locale files (discovered by glob, so new areas are covered
 * automatically), the server message and report dictionaries, and system role
 * names — against ZH_BANNED and ZH_TYPOGRAPHY. Exceptions must be justified in
 * zh-terminology.allowlist.ts.
 */
import { describe, it, expect } from 'vitest'
import zhRoot from '../../i18n/zh.json'
import { ZH_BANNED, ZH_TYPOGRAPHY, zhLeaves, type ZhLeaf, type ZhRule } from '../../i18n/zhTerminology'
import { ZH_ALLOW } from './zh-terminology.allowlist'
import { MESSAGES } from '../../../server/i18n/messages'
import { REPORT_STRINGS_ZH } from '../../../server/reports/i18n'
import { SYSTEM_ROLES } from '../../../shared/access'
import { FRAMEWORKS } from '../../lib/frameworks'

const zhAreas = import.meta.glob<{ default: Record<string, unknown> }>('../../i18n/locales/zh/*.json', { eager: true })

function collect(): { leaves: ZhLeaf[]; files: number } {
  const leaves: ZhLeaf[] = [...zhLeaves(zhRoot, '').map((l) => ({ ...l, path: `zh.json:${l.path}` }))]
  let files = 1
  for (const [file, mod] of Object.entries(zhAreas)) {
    const name = file.split('/').pop()!
    files++
    leaves.push(...zhLeaves(mod.default, '').map((l) => ({ ...l, path: `zh/${name}:${l.path}` })))
  }
  for (const [k, v] of Object.entries(MESSAGES.zh)) leaves.push({ path: `server/i18n/messages.ts:${k}`, text: v })
  for (const [k, v] of Object.entries(REPORT_STRINGS_ZH)) leaves.push({ path: `server/reports/i18n.ts:${k}`, text: v })
  for (const [slug, role] of Object.entries(SYSTEM_ROLES)) {
    leaves.push({ path: `shared/access/roles.ts:${slug}.nameZh`, text: role.nameZh })
  }
  // Framework names and descriptions shown in the zh UI (src/lib/frameworks.ts).
  for (const f of FRAMEWORKS) {
    for (const k of ['nameZh', 'bodyZh', 'descriptionZh', 'versionZh'] as const) {
      if (f[k]) leaves.push({ path: `src/lib/frameworks.ts:${f.id}.${k}`, text: f[k]! })
    }
  }
  return { leaves, files }
}

const { leaves, files } = collect()

function allowed(rule: string, path: string): boolean {
  return (ZH_ALLOW[rule] ?? []).some((a) => (typeof a.path === 'string' ? a.path === path : a.path.test(path)))
}

function hits(rule: ZhRule): string[] {
  return leaves.filter((l) => rule.pattern.test(l.text) && !allowed(rule.id, l.path)).map((l) => `${l.path}: ${l.text}`)
}

describe('zh terminology gate', () => {
  it('scans the whole zh surface', () => {
    expect(files).toBeGreaterThan(40)
    expect(leaves.length).toBeGreaterThan(5000)
  })

  it('has unique rule ids and allowlist entries that name real rules', () => {
    const ids = [...ZH_BANNED, ...ZH_TYPOGRAPHY].map((r) => r.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(Object.keys(ZH_ALLOW).filter((id) => !ids.includes(id))).toEqual([])
    for (const entries of Object.values(ZH_ALLOW)) for (const e of entries) expect(e.why.length).toBeGreaterThan(10)
  })

  it('has no stale allowlist entries', () => {
    const rules = new Map([...ZH_BANNED, ...ZH_TYPOGRAPHY].map((r) => [r.id, r]))
    const stale = Object.entries(ZH_ALLOW).flatMap(([id, entries]) =>
      entries
        .filter(
          (e) =>
            !leaves.some(
              (l) =>
                (typeof e.path === 'string' ? l.path === e.path : e.path.test(l.path)) &&
                rules.get(id)!.pattern.test(l.text),
            ),
        )
        .map((e) => `${id}: ${String(e.path)}`),
    )
    expect(stale).toEqual([])
  })

  describe('banned terms', () => {
    for (const rule of ZH_BANNED) {
      it(`${rule.id}: ${rule.pattern} → ${rule.use}`, () => {
        expect(hits(rule), rule.why).toEqual([])
      })
    }
  })

  describe('typography', () => {
    for (const rule of ZH_TYPOGRAPHY) {
      it(`${rule.id} → ${rule.use}`, () => {
        expect(hits(rule), rule.why).toEqual([])
      })
    }
  })
})
