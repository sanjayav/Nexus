/**
 * The helpers that pick one language for data with two forms: units, item
 * splits, period names, organisation names and the AI provider's name. Each
 * is the single place its rule lives (see the language-mix gate for strings).
 */
import i18n from '../../i18n'
import { fmt } from '../../lib/fmt'
import { splitLabel } from '../../lib/splitLabel'
import { periodDisplayLabel } from '../../lib/periodLabel'
import { aiProviderLabel } from '../../lib/aiProviderLabel'
import { factorActivityLabel, sourceTitle } from '../../components/factors/factorMeta'
import { orgDisplayName, orgLegalName } from '../../../shared/org/displayName'
import { DEFAULT_MAINLAND_PROVIDER_LABEL } from '../../../shared/aiProvider'

const t = (key: string, opts?: Record<string, unknown>) => i18n.t(key, opts ?? {})
const HAN = /[\u4e00-\u9fff]/

describe('organisation and period names (no dictionary needed)', () => {
  const org = { name: 'Aeiforo Group', name_zh: 'Aeiforo 集团', legal_name: 'Aeiforo Group Ltd', legal_name_zh: null }

  it('shows the Chinese organisation name to a Chinese reader and the canonical one otherwise', () => {
    expect(orgDisplayName(org, 'zh-CN')).toBe('Aeiforo 集团')
    expect(orgDisplayName(org, 'en')).toBe('Aeiforo Group')
    expect(orgDisplayName({ name: 'Acme', name_zh: '  ' }, 'zh')).toBe('Acme')
    expect(orgDisplayName({ name: 'Acme' }, null)).toBe('Acme')
    expect(orgLegalName(org, 'zh')).toBe('Aeiforo Group Ltd')
    expect(orgLegalName({ legal_name: null, legal_name_zh: null }, 'zh')).toBeNull()
  })

  it('shows a default-shaped period name in the reader’s language and leaves written names alone', () => {
    expect(periodDisplayLabel('FY2026', 'zh')).toBe('2026 年度')
    expect(periodDisplayLabel('FY 2026', 'zh-CN')).toBe('2026 年度')
    expect(periodDisplayLabel('2026 年度', 'en')).toBe('FY 2026')
    expect(periodDisplayLabel('FY2026', 'en')).toBe('FY2026')
    expect(periodDisplayLabel('2026 年度', 'zh')).toBe('2026 年度')
    expect(periodDisplayLabel('Calendar 2026 restated', 'zh')).toBe('Calendar 2026 restated')
    expect(periodDisplayLabel(null, 'zh')).toBeUndefined()
  })
})

describe('English screen', () => {
  it('labels splits and units in English, never as raw tokens', () => {
    expect(splitLabel(t, 'scope_2_location')).toBe('Scope 2 · location-based')
    expect(splitLabel(t, 'scope_3_c7')).toBe('Scope 3 · Category 7')
    expect(splitLabel(t, 'some_new_split')).toBe('some new split')
    expect(splitLabel(t, null)).toBe('')
    expect(fmt.unit('tCO2e')).toBe('tCO₂e')
    expect(fmt.unit('m3/unit')).toBe('m³/unit')
    expect(fmt.exact(12, 'tonnes')).toBe('12 tonnes')
  })

  it('cites Chinese-titled factor sources in English', () => {
    expect(sourceTitle(i18n.t, 'MEE/NBS 关于发布2023年电力二氧化碳排放因子的公告')).not.toMatch(HAN)
    expect(sourceTitle(i18n.t, 'MEE 环办气候函〔2023〕43号 — national grid average emission factor')).not.toMatch(HAN)
    expect(sourceTitle(i18n.t, 'IEA Emissions Factors 2024')).toBe('IEA Emissions Factors 2024')
  })
})

describe('Chinese screen', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('zh')
  })
  afterAll(async () => {
    await i18n.changeLanguage('en')
  })

  it('labels splits in Chinese', () => {
    expect(splitLabel(t, 'scope_2_location')).toBe('范围2 · 基于位置')
    expect(splitLabel(t, 'scope_3_c7')).toBe('范围3 · 类别 7')
    expect(splitLabel(t, 'female')).toBe('女性')
  })

  it('writes unit words in Chinese through fmt, keeping symbols', () => {
    expect(fmt.unit('tonnes')).toBe('吨')
    expect(fmt.unit('kgCO2e/litre')).toBe('kgCO₂e/升')
    expect(fmt.unit('megalitres consumed')).toMatch(HAN)
    expect(fmt.unit('tCO2e/CNY million')).toBe('tCO₂e/百万元')
    expect(fmt.unit('kWh')).toBe('kWh')
    expect(fmt.exact(12, 'tonnes')).toBe('12 吨')
  })

  it('names emission factors and the unnamed mainland AI provider in Chinese', () => {
    expect(factorActivityLabel(i18n.t, 'Grid electricity')).toBe('电网电力')
    expect(factorActivityLabel(i18n.t, 'Flight long-haul (economy)')).toMatch(HAN)
    expect(factorActivityLabel(i18n.t, 'A factor someone added')).toBe('A factor someone added')
    const unnamed = { provider: 'openai_compatible', provider_label: DEFAULT_MAINLAND_PROVIDER_LABEL }
    expect(aiProviderLabel(t, unnamed)).toBe('境内服务商')
    expect(aiProviderLabel(t, { provider: 'openai_compatible', provider_label: '通义千问' })).toBe('通义千问')
  })
})
