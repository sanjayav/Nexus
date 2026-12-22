/**
 * 统一社会信用代码 (GB 32100-2015) and stock-code validation — the same
 * functions the API (setup checklist, provisioning) and the forms use.
 */
import {
  formatHShareCode,
  isAShareCode,
  isHShareCode,
  normaliseUscc,
  usccCheckChar,
  validateUscc,
} from '../../../shared/org/identifiers'

describe('统一社会信用代码', () => {
  it('accepts a published valid code and computes its check character', () => {
    expect(validateUscc('91350100M000100Y43')).toEqual({ ok: true, value: '91350100M000100Y43' })
    expect(usccCheckChar('91350100M000100Y4')).toBe('3')
  })

  it('normalises case, spaces and hyphens before checking', () => {
    expect(normaliseUscc(' 9135 0100-m000100y43 ')).toBe('91350100M000100Y43')
    expect(validateUscc('91350100m000100y43')).toMatchObject({ ok: true })
  })

  it('maps a check-digit remainder of 31 to 0', () => {
    // Weighted sum 0 → 31 − 0 = 31 → '0'.
    expect(usccCheckChar('00000000000000000')).toBe('0')
  })

  it('names the failing rule', () => {
    expect(validateUscc('9135010')).toEqual({ ok: false, error: 'length' })
    expect(validateUscc('91350100M000100YI3')).toEqual({ ok: false, error: 'charset' })
    expect(validateUscc('9135A100M000100Y43')).toEqual({ ok: false, error: 'region' })
    expect(validateUscc('91350100M000100Y44')).toEqual({ ok: false, error: 'check' })
  })

  it('rejects letters outside the 31-character set (I, O, S, V, Z)', () => {
    for (const ch of 'IOSVZ') expect(usccCheckChar(`9135010${ch}M000100Y4`.slice(0, 17))).toBeNull()
  })
})

describe('stock codes', () => {
  it('A shares: SSE 60 / STAR 688, SZSE 00 / ChiNext 30, BSE 8 / 4 / 92', () => {
    for (const c of ['600519', '688981', '000001', '300750', '830799', '430047', '920002'])
      expect(isAShareCode(c)).toBe(true)
    for (const c of ['12345', '700000', '6005191', 'abc']) expect(isAShareCode(c)).toBe(false)
  })

  it('H shares: 4–5 digits, shown as 0XXXX.HK', () => {
    expect(isHShareCode('2888')).toBe(true)
    expect(isHShareCode('00700')).toBe(true)
    expect(isHShareCode('123')).toBe(false)
    expect(formatHShareCode('700')).toBe('700')
    expect(formatHShareCode('2888')).toBe('02888.HK')
  })
})
