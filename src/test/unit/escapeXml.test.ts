/** shared/escape.ts — the escapeXml used by the server (e-mail / notifications / iXBRL). */
import { escapeXml } from '../../../shared/escape'

describe('escapeXml', () => {
  it('escapes <, >, &, \', "', () => {
    expect(escapeXml('<a>')).toBe('&lt;a&gt;')
    expect(escapeXml('A & B')).toBe('A &amp; B')
    expect(escapeXml("it's")).toBe('it&apos;s')
    expect(escapeXml('"x"')).toBe('&quot;x&quot;')
  })

  it('is a no-op on safe text', () => {
    expect(escapeXml('hello world 123')).toBe('hello world 123')
  })

  it('is NOT idempotent — the literal output of escapeXml will be re-escaped', () => {
    // Documents reality: applying escapeXml twice double-escapes the ampersand.
    const once = escapeXml('A & B')
    const twice = escapeXml(once)
    expect(twice).toBe('A &amp;amp; B')
  })

  it('handles all five chars in one string', () => {
    expect(escapeXml(`<&>'"`)).toBe('&lt;&amp;&gt;&apos;&quot;')
  })
})
