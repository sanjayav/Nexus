/**
 * en is the source of truth; zh must translate every key. Chinese has no
 * singular plural form, so en `_one` keys need no zh counterpart.
 */
import en from '../../i18n/en.json'
import zh from '../../i18n/zh.json'

type Dict = Record<string, unknown>
const enAreas = import.meta.glob<{ default: Dict }>('../../i18n/locales/en/*.json', { eager: true })
const zhAreas = import.meta.glob<{ default: Dict }>('../../i18n/locales/zh/*.json', { eager: true })

function leaves(o: unknown, prefix = ''): string[] {
  if (o === null || typeof o !== 'object') return [prefix]
  return Object.entries(o as Dict).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k))
}
function keySet(root: Dict, areas: Record<string, { default: Dict }>): Set<string> {
  const keys = new Set(leaves(root))
  for (const [path, mod] of Object.entries(areas)) {
    const area = path
      .split('/')
      .pop()!
      .replace(/\.json$/, '')
    for (const k of leaves(mod.default)) keys.add(`${area}.${k}`)
  }
  return keys
}

describe('i18n parity', () => {
  const enKeys = keySet(en as Dict, enAreas)
  const zhKeys = keySet(zh as Dict, zhAreas)

  it('has the same area files in en and zh', () => {
    const names = (m: Record<string, unknown>) =>
      Object.keys(m)
        .map((p) => p.split('/').pop())
        .sort()
    expect(names(zhAreas)).toEqual(names(enAreas))
  })

  it('translates every en key into zh', () => {
    const missing = [...enKeys].filter((k) => !k.endsWith('_one') && !zhKeys.has(k))
    expect(missing).toEqual([])
  })

  it('has no zh keys that en lacks', () => {
    expect([...zhKeys].filter((k) => !enKeys.has(k))).toEqual([])
  })
})
