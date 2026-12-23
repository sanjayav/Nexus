import { fmt } from '../../lib/fmt'

describe('fmt', () => {
  it('formats exact values with grouping and chemical subscripts', () => {
    expect(fmt.exact(1937.3, 'tCO2e', { locale: 'en-GB' })).toBe('1,937.3 tCO₂e')
    expect(fmt.exact('4749.125', 'GJ', { locale: 'en-GB' })).toBe('4,749.125 GJ')
  })

  it('compacts with 万/亿 in Chinese and K/M in English', () => {
    expect(fmt.compact(19373, { locale: 'zh-CN' })).toBe('1.9万')
    expect(fmt.compact(320_000_000, { locale: 'zh-CN' })).toBe('3.2亿')
    expect(fmt.compact(19373, { locale: 'en-GB' })).toBe('19.4K')
    expect(fmt.compact(950, { locale: 'zh-CN' })).toBe('950')
  })

  it('is null-safe and coerces NUMERIC strings', () => {
    expect(fmt.number(null)).toBe('—')
    expect(fmt.number('abc')).toBe('—')
    expect(fmt.number('1234.5', { locale: 'en-GB' })).toBe('1,234.5')
  })

  it('signs deltas with a true minus', () => {
    expect(fmt.delta(12.34, { percent: true, locale: 'en-GB' })).toBe('+12.3%')
    expect(fmt.delta(-3, { locale: 'en-GB' })).toBe('−3')
  })

  it('keeps bare ISO dates on their calendar day in any zone', () => {
    expect(fmt.date('2026-10-10', { style: 'iso', timeZone: 'Pacific/Kiritimati' })).toBe('2026-10-10')
    expect(fmt.date('2026-10-10', { style: 'iso', timeZone: 'America/Los_Angeles' })).toBe('2026-10-10')
    expect(fmt.date('2026-10-10', { style: 'short', locale: 'zh-CN', timeZone: 'Asia/Shanghai' })).toBe('10月10日')
  })

  it('table dates are compact ISO in Chinese and medium in English; prose is unchanged', () => {
    expect(fmt.tableDate('2026-12-22', { locale: 'zh-CN' })).toBe('2026-12-22')
    expect(fmt.tableDate('2026-12-22', { locale: 'en-GB' })).toBe('22 Dec 2026')
    expect(fmt.date('2026-12-22', { locale: 'zh-CN' })).toBe('2026年12月22日')
    // A bare calendar day stays that day in any zone; an instant follows the zone asked for.
    expect(fmt.tableDate('2026-12-22', { locale: 'zh-CN', timeZone: 'America/Los_Angeles' })).toBe('2026-12-22')
    expect(fmt.tableDate('2026-12-22T18:30:00Z', { locale: 'zh-CN', timeZone: 'Asia/Shanghai' })).toBe('2026-12-23')
    expect(fmt.tableDate(null, { locale: 'zh-CN' })).toBe('—')
    expect(fmt.tableDate('not a date', { locale: 'en-GB' })).toBe('—')
  })

  it('table date-times are ISO date plus 24-hour time in Chinese', () => {
    const at = '2026-12-22T06:05:09Z'
    expect(fmt.tableDateTime(at, { locale: 'zh-CN', timeZone: 'Asia/Shanghai' })).toBe('2026-12-22 14:05')
    expect(fmt.tableDateTime(at, { locale: 'zh-CN', timeZone: 'Asia/Shanghai', seconds: true })).toBe(
      '2026-12-22 14:05:09',
    )
    expect(fmt.tableDateTime('2026-12-22T16:05:00Z', { locale: 'zh-CN', timeZone: 'Asia/Shanghai' })).toBe(
      '2026-12-23 00:05',
    )
    expect(fmt.tableDateTime(at, { locale: 'en-GB', timeZone: 'UTC' })).toBe(
      fmt.dateTime(at, { locale: 'en-GB', timeZone: 'UTC' }),
    )
    expect(fmt.tableDateTime(undefined, { locale: 'zh-CN' })).toBe('—')
  })

  it('subscripts greenhouse-gas formulae inside display text and leaves codes alone', () => {
    expect(fmt.chem('Biogenic CO2 emissions')).toBe('Biogenic CO₂ emissions')
    expect(fmt.chem('Scope 1 (tCO2e)')).toBe('Scope 1 (tCO₂e)')
    expect(fmt.chem('kgCO2e/MWh')).toBe('kgCO₂e/MWh')
    expect(fmt.chem('CH4, N2O, SF6 and NF3')).toBe('CH₄, N₂O, SF₆ and NF₃')
    expect(fmt.chem('生物源 CO2 排放（tCO2e）')).toBe('生物源 CO₂ 排放（tCO₂e）')
    // Already-subscripted text, codes and years are untouched.
    expect(fmt.chem('CO₂ and tCO₂e')).toBe('CO₂ and tCO₂e')
    expect(fmt.chem('CN2026 · EN15 · ISO 14064 · GRI 305-1 · CO2026')).toBe(
      'CN2026 · EN15 · ISO 14064 · GRI 305-1 · CO2026',
    )
    expect(fmt.chem('XCH4Y')).toBe('XCH4Y')
    expect(fmt.chem(null)).toBe('')
  })
})
