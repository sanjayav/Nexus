/**
 * Chinese display helpers: calculator text in a zh-only session (the en chunk
 * is never loaded there), units, relative time spacing, Han–Han spacing after
 * interpolation, and a framework's own Chinese section names.
 */
import i18n from '../../i18n'
import { localizeCalc, localizeCalcNote, localizeUnit } from '../../calculators/labels'
import { CALCULATORS } from '../../calculators/registry'
import { itemSectionLabel, itemSubsectionLabel } from '../../components/value-entry/labels'
import { fmt } from '../../lib/fmt'
import { tidyZhSpacing } from '../../i18n/zhSpacing'

const t = (key: string, opts?: Record<string, unknown>) => i18n.t(key, opts)

describe('zh display', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('zh')
    // A zh session never loads the en dictionary.
    i18n.removeResourceBundle('en', 'translation')
  })
  afterAll(async () => {
    await i18n.reloadResources('en')
    await i18n.changeLanguage('en')
  })

  it('translates calculator notes and units without the English dictionary', () => {
    expect(localizeCalcNote(t, 'IPCC 2006')).not.toBe('')
    expect(localizeCalcNote(t, 'Operational control approach')).toMatch(/[\u4e00-\u9fff]/)
    expect(localizeUnit(t, 'Million tons')).toBe('百万吨')
    expect(localizeUnit(t, 'megalitres')).toBe('百万升')
    expect(localizeUnit(t, 'fatalities')).toMatch(/[\u4e00-\u9fff]/)
    expect(localizeUnit(t, 'tonnes CO2e')).toBe('吨二氧化碳当量')
    expect(localizeUnit(t, 'yes/no')).toBe('是/否')
    expect(localizeUnit(t, 'kgCO2e/m²/yr')).toBe('kgCO2e/m²/年')
    expect(localizeUnit(t, 'tCO2e/EUR million')).toBe('tCO2e/百万欧元')
    expect(localizeUnit(t, 'tCO2e')).toBe('tCO2e')
  })

  it('localises a whole calculator', () => {
    const calc = localizeCalc(t, CALCULATORS[0])
    expect(calc.title).toMatch(/[\u4e00-\u9fff]/)
    expect(calc.footnotes?.some((f) => /[\u4e00-\u9fff]/.test(f))).toBe(true)
  })

  it('spaces digits from Han characters in relative time', () => {
    const now = Date.parse('2026-12-22T12:00:00Z')
    expect(fmt.relative(now - 3 * 3600e3, { now, locale: 'zh-CN' })).toBe('3 小时前')
    expect(fmt.relative(now - 5 * 60e3, { now, locale: 'zh-CN' })).toBe('5 分钟前')
    expect(fmt.relative(now - 3 * 3600e3, { now, locale: 'en' })).toBe('3 hours ago')
  })

  it('drops a stray space between two Han characters after interpolation', () => {
    expect(tidyZhSpacing('上交所可持续发展报告指引 的 12 项披露')).toBe('上交所可持续发展报告指引的 12 项披露')
    expect(tidyZhSpacing('GRI 的披露')).toBe('GRI 的披露')
    expect(
      i18n.t('contentIndex.coverage.sentence', {
        framework: '上交所指引',
        total: 3,
        fully: 1,
        partially: 1,
        omitted: 1,
      }),
    ).toMatch(/^上交所指引的 3 项/)
  })

  it("prefers the framework's own Chinese section names", () => {
    const item = { section: 'Environment', subsection: 'Pollution', section_zh: '环境', subsection_zh: '污染防治' }
    expect(itemSectionLabel(i18n.t, item)).toBe('环境')
    expect(itemSubsectionLabel(i18n.t, item)).toBe('污染防治')
    expect(itemSectionLabel(i18n.t, { section: 'Emissions' })).not.toBe('')
  })
})
