/**
 * `orgSlug` (shared/org/identifiers) — the slug stem a provisioned tenant gets
 * (api/platform/tenants appends a random suffix).
 */
import { orgSlug } from '../../../shared/org/identifiers'

describe('orgSlug', () => {
  it('returns "org" for an empty or symbol-only name', () => {
    expect(orgSlug('')).toBe('org')
    expect(orgSlug('  ---  ')).toBe('org')
  })

  it('returns "org" for a Chinese-only name (no transliteration)', () => {
    expect(orgSlug('华能新材料股份有限公司')).toBe('org')
  })

  it('strips punctuation and lowercases', () => {
    expect(orgSlug('Acme Inc!')).toBe('acme-inc')
  })

  it('truncates to 48 chars without a trailing dash', () => {
    expect(orgSlug('a'.repeat(100))).toHaveLength(48)
    expect(orgSlug(`${'a'.repeat(47)} b`)).toBe('a'.repeat(47))
  })

  it('drops non-ASCII letters rather than transliterating', () => {
    expect(orgSlug('Société')).toBe('soci-t')
  })

  it('collapses runs of non-alphanumerics and trims dashes', () => {
    expect(orgSlug('foo!!!---bar')).toBe('foo-bar')
    expect(orgSlug('---foo---')).toBe('foo')
    expect(orgSlug('Huaxin 华新 2026')).toBe('huaxin-2026')
  })
})
