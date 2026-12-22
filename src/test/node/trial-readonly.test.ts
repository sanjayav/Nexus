/**
 * The expired-trial read-only gate (server/auth/principal.ts): which requests may still
 * write, and a structural check that every route authenticates through
 * requireSession / requirePermission (which apply the gate) rather than the
 * identity-only verifyToken.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { READ_ONLY_ALLOWLIST, allowedWhenReadOnly } from '../../../server/auth/principal'

describe('allowedWhenReadOnly', () => {
  it('reads always pass', () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS'])
      expect(allowedWhenReadOnly({ method, url: '/api/org?view=tree' })).toBe(true)
  })
  it('mutations pass only on the allow-list', () => {
    expect(allowedWhenReadOnly({ method: 'POST', url: '/api/billing' })).toBe(true)
    expect(allowedWhenReadOnly({ method: 'POST', url: '/api/auth/mfa/disable' })).toBe(true)
    expect(allowedWhenReadOnly({ method: 'PATCH', url: '/api/notifications?id=1' })).toBe(true)
    expect(allowedWhenReadOnly({ method: 'PUT', url: '/api/user-locale/' })).toBe(true)
    expect(allowedWhenReadOnly({ method: 'POST', url: '/api/support-access?action=approve' })).toBe(true)
    expect(allowedWhenReadOnly({ method: 'POST', url: '/api/org?action=assign' })).toBe(false)
    expect(allowedWhenReadOnly({ method: 'DELETE', url: '/api/users/abc' })).toBe(false)
    expect(allowedWhenReadOnly({ method: 'POST', url: '/api/billingx' })).toBe(false)
    expect(allowedWhenReadOnly({ method: 'POST', url: '/api/authx/login' })).toBe(false)
  })
  it('a request without a URL is gated (fails closed)', () => {
    expect(allowedWhenReadOnly({ method: 'POST' })).toBe(false)
  })
  it('every allow-list entry says why', () => {
    for (const a of READ_ONLY_ALLOWLIST) expect(a.why.length).toBeGreaterThan(20)
  })
})

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.tsx?$/.test(name)) out.push(p)
  }
  return out
}

describe('every route goes through the gate', () => {
  it('no route file calls verifyToken() directly', () => {
    const offenders = walk(join(process.cwd(), 'api'))
      .filter((f) => !/[/\\]_[^/\\]*$/.test(f))
      .filter((f) => /\bverifyToken\s*\(/.test(readFileSync(f, 'utf8')))
    expect(offenders).toEqual([])
  })
})
