/**
 * The numeral check (server/ai/numerals.ts): which figures of a generated
 * text are verified by the typed facts of a tool result, the user's own text
 * and the source dates, and which are reported. The fabricated-number cases
 * come from an independent review of the first version, which accepted them.
 */
import { describe, it, expect } from 'vitest'
import { checkNumerals, collectFacts, extractNumerals, parseChineseInteger } from '../../../server/ai/numerals'

/** One tool result, as the assistant's tools return them. */
const TOOL_RESULT = {
  status: 'ok',
  count: 1,
  items: [
    {
      cite: 'c12',
      assignment_id: '3f2b8a10-1111-4222-8333-444455556666',
      code: '305-1',
      value: '273744',
      value_unit: 'tCO2e',
      year: 2025,
      change_pct: -3.2,
      size_bytes: 48213,
      due_date: '2026-03-31',
      approved_at: '2026-02-01T08:15:00Z',
      open: 'a4',
      href: '/data/entry/9911?assignment=3f2b8a10',
      narrative: 'Three sites were audited; 640 MWh came from solar.',
      disclosure: 'Direct emissions 77',
    },
  ],
}
const facts = collectFacts(TOOL_RESULT)
const unverified = (text: string, user: string[] = []) =>
  checkNumerals(text, [...facts.texts, ...user], facts.values, { dates: facts.dates }).unverified.map((u) => u.text)

describe('facts of a tool result', () => {
  it('are the typed values, dates and named prose only', () => {
    expect(facts.values.sort((a, b) => a - b)).toEqual([-3.2, 1, 2025, 273744])
    expect(facts.dates).toEqual(['2026-03-31', '2026-02-01T08:15:00Z'])
    expect(facts.texts).toEqual(['Three sites were audited; 640 MWh came from solar.'])
  })

  it('never turn an identifier, a link, a file size or a date into a figure', () => {
    // UUID fragment, citation key, link id, byte size, digits of a title.
    for (const n of ['4222', '8333', '12', '9911', '48213', '77'])
      expect(unverified(`Total was ${n} tCO2e.`), n).toEqual([n])
    // Date parts and years of dates.
    expect(unverified('Intensity was 31 tCO2e per unit and 2026 sites.')).toEqual(['31', '2026'])
    expect(unverified('Emissions fell 31% this year.')).toEqual(['31%'])
  })
})

describe('fabricated figures are reported', () => {
  it.each([
    ['a range that starts with an invented number', 'Between 1,200–273744 tCO2e.', ['1,200']],
    ['a small number with a unit', 'Emissions were 9 tCO2e.', ['9']],
    ['a small number with a currency', 'It cost $9 and RMB 7.', ['9', '7']],
    ['a unit written without a space', 'Emissions were 500tCO2e.', ['500']],
    ['a letter prefix and a fiscal year', 'Value X99999 and Q4 of FY2031.', ['99999', '2031']],
    ['a figure after Scope / Table numbering', 'Scope 3 and 50000 tonnes; Table 5 to 88888.', ['50000', '88888']],
    ['a figure after 范围 / 第 numbering', '范围3和50000吨；第5000000项。', ['50000', '5000000']],
    ['a currency code is not an identifier', 'RMB 5000000 was spent.', ['5000000']],
    ['a percentage that is the value times 100', 'Share was 27374400%.', ['27374400%']],
    ['a decimal point in place of a thousands separator', 'Value 273.744 tCO2e.', ['273.744']],
    ['a signed percentage', 'Change of -48213%.', ['48213%']],
    ['space-separated thousands', 'Total 999 999 tCO2e.', ['999', '999']],
    ['magnitude suffixes', 'About 274k tCO2e; 2.7e5 total.', ['274k', '2.7']],
    ['Chinese numerals', '排放量为二十七万吨。', ['二十七万']],
    ['digits with a Chinese magnitude', '排放量为 27.4 万吨。', ['27.4 万']],
    ['digits with 千 as a magnitude', '共 5千吨。', ['5千']],
    ['a small Chinese numeral with a unit', '排放九吨。', ['九']],
    ['成, 百分之 and a fraction', '减排三成，占比百分之五，约三分之一。', ['三成', '百分之五', '三分之一']],
    ['a Chinese numeral that cannot be parsed', '约数百万吨。', ['百万']],
    ['full-width digits', '排放量为 ９９９９ 吨，增长 １５％。', ['９９９９', '１５％']],
  ])('%s', (_name, text, expected) => {
    expect(unverified(text)).toEqual(expected)
  })
})

describe('sourced figures pass', () => {
  it.each([
    ['thousands separators', 'Total 273,744 tCO2e in 2025.'],
    ['a change written without its sign', 'Emissions were down 3.2% on the year.'],
    ['full-width digits and separators', '排放量为 ２７３，７４４ 吨。'],
    ['Chinese numerals', '排放量为二十七万三千七百四十四吨，二〇二五年。'],
    ['digits with a Chinese magnitude', '约 27.3744 万吨。'],
    ['dates that a source date confirms', 'Due 31 March 2026 (2026年3月31日), approved on February 1, 2026 at 08:15.'],
    ['a figure quoted from a narrative the tool returned', 'Solar supplied 640 MWh.'],
    ['small bare counts', 'There are 9 sites and 3 reports; 三个基地。'],
    [
      'identifiers',
      'Per GRI 305-1, ISO 14064-1:2018 and IFRS S2: Scope 1, 2 and 3, Category 15, PM2.5, N2O, Q4 [c12].',
    ],
    ['Chinese identifiers and set phrases', '十四五期间，第三方核查了范围三的二氧化碳排放，共三四个基地。'],
  ])('%s', (_name, text) => {
    expect(unverified(text)).toEqual([])
  })

  it('the user’s own numbers count, a date only as a date', () => {
    const user = ['Compare with our target of 250,000 tCO2e by 2030-06-30.']
    expect(unverified('That is above the target of 250,000 tCO2e set for 30 June 2030.', user)).toEqual([])
    expect(unverified('The gap is 30 tCO2e.', user)).toEqual(['30'])
  })

  it('a stored ratio may be written as a percentage, a whole number may not', () => {
    expect(checkNumerals('Share: 12.5%.', [], [0.125]).verified).toBe(true)
    expect(checkNumerals('Share: 500%.', [], [5]).verified).toBe(false)
    expect(checkNumerals('占比四分之一。', [], [25]).verified).toBe(true)
  })
})

describe('extraction', () => {
  it('reports offsets into the original text', () => {
    const text = '排放量为 ２７.４ 万吨，同比下降百分之五。'
    const hits = extractNumerals(text)
    expect(hits.map((h) => [h.text, h.value, h.scaled, h.percent])).toEqual([
      ['２７.４ 万', 27.4, 274000, false],
      ['百分之五', 5, undefined, true],
    ])
    for (const h of hits) expect(text.slice(h.start, h.end)).toBe(h.text)
  })

  it('parses Chinese integers and rejects malformed runs', () => {
    expect(parseChineseInteger('二十七万')).toBe(270000)
    expect(parseChineseInteger('一亿二千万')).toBe(120000000)
    expect(parseChineseInteger('三千二百零五')).toBe(3205)
    expect(parseChineseInteger('十二')).toBe(12)
    expect(parseChineseInteger('两千')).toBe(2000)
    expect(parseChineseInteger('二〇二六')).toBe(2026)
    expect(parseChineseInteger('百万')).toBeNull()
    expect(parseChineseInteger('十百')).toBeNull()
  })
})
