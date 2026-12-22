/**
 * Auth hardening: token types (MFA bypass), proxy-aware client IP, residency
 * fail-closed, no DDL outside db/migrations, migration runner + demo-seed guards.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { SignJWT } from 'jose'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const SECRET = 'x'.repeat(48)
beforeAll(() => {
  process.env.JWT_SECRET = SECRET
})

describe('session vs purpose tokens (MFA bypass)', () => {
  it('a pre-MFA temp token is never accepted as a session', async () => {
    const { signPurposeToken, verifySessionJwt, verifyPurposeToken } = await import('../../../server/auth/tokens')
    const temp = await signPurposeToken({ sub: 'u1', org: 'o1', email: 'a@b.c', purpose: 'mfa' }, '5m')
    expect(await verifySessionJwt(temp)).toBeNull()
    expect(await verifyPurposeToken(temp, 'mfa')).toMatchObject({ sub: 'u1', purpose: 'mfa' })
    expect(await verifyPurposeToken(temp, 'other')).toBeNull()
  })

  it('a session token verifies as a session and not as a purpose token', async () => {
    const { signToken, verifySessionJwt, verifyPurposeToken } = await import('../../../server/auth/tokens')
    const t = await signToken({ sub: 'u1', org: 'o1', email: 'a@b.c', org_region: 'us', tv: 3 })
    expect(await verifySessionJwt(t)).toMatchObject({ sub: 'u1', org: 'o1', email: 'a@b.c', org_region: 'us', tv: 3 })
    expect(await verifyPurposeToken(t, 'mfa')).toBeNull()
  })

  it('legacy / foreign tokens signed with the same secret are rejected (no typ, SSO state, forged purpose)', async () => {
    const { verifySessionJwt } = await import('../../../server/auth/tokens')
    const key = new TextEncoder().encode(SECRET)
    const legacy = await new SignJWT({ sub: 'u1', org: 'o1', email: 'a' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(key)
    const ssoState = await new SignJWT({ connectionId: 'c', nonce: 'n' })
      .setProtectedHeader({ alg: 'HS256' })
      .setExpirationTime('10m')
      .sign(key)
    const forged = await new SignJWT({ sub: 'u1', org: 'o1', typ: 'session', purpose: 'mfa' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('nexus')
      .setAudience('nexus:session')
      .setExpirationTime('1h')
      .sign(key)
    expect(await verifySessionJwt(legacy)).toBeNull()
    expect(await verifySessionJwt(ssoState)).toBeNull()
    expect(await verifySessionJwt(forged)).toBeNull()
  })

  it('authenticate() refuses purpose tokens before touching the database', async () => {
    const { signPurposeToken } = await import('../../../server/auth/tokens')
    const { authenticate } = await import('../../../server/auth/principal')
    const temp = await signPurposeToken({
      sub: '00000000-0000-4000-8000-000000000001',
      org: 'o1',
      email: 'a@b.c',
      purpose: 'mfa',
    })
    expect(await authenticate({ headers: { authorization: `Bearer ${temp}` } }, { apiKeys: true })).toEqual({
      ok: false,
      reason: 'invalid',
    })
  })

  it('session tokens live 12 hours and carry the sign-in time across refreshes', async () => {
    const { signSession, verifySessionJwt, SESSION_TTL_SECONDS } = await import('../../../server/auth/tokens')
    const authAt = Math.floor(Date.now() / 1000) - 3600
    const s = await signSession({ sub: 'u1', org: 'o1', email: '', authAt })
    const c = await verifySessionJwt(s.token)
    expect(c?.authAt).toBe(authAt)
    expect(SESSION_TTL_SECONDS).toBe(12 * 3600)
    expect(Math.abs(new Date(s.expiresAt).getTime() / 1000 - (Date.now() / 1000 + SESSION_TTL_SECONDS))).toBeLessThan(5)
  })

  it('MFA disable requires the second factor, not just the password', () => {
    const src = readFileSync(join(process.cwd(), 'api/auth/mfa/disable.ts'), 'utf8')
    expect(src).toMatch(/code: z\.string\(\)\.min\(6\)/)
    expect(src).toMatch(/checkMfaCode\(/)
  })
})

describe('clientIp — proxy headers trusted only behind a configured proxy', () => {
  const req = (xff?: string, peer = '10.0.0.9', real?: string) => ({
    headers: { ...(xff ? { 'x-forwarded-for': xff } : {}), ...(real ? { 'x-real-ip': real } : {}) },
    socket: { remoteAddress: peer },
  })
  it('default (not on Vercel): ignores a client-supplied X-Forwarded-For', async () => {
    const { clientIp } = await import('../../../server/http/ip')
    expect(clientIp(req('1.2.3.4'), {})).toBe('10.0.0.9')
  })
  it('vercel mode: uses the edge-set headers', async () => {
    const { clientIp } = await import('../../../server/http/ip')
    expect(clientIp(req('1.2.3.4, 5.6.7.8', '10.0.0.9', '1.2.3.4'), { VERCEL: '1' })).toBe('1.2.3.4')
    expect(clientIp(req('1.2.3.4'), { NEXUS_TRUSTED_PROXY: 'vercel' })).toBe('1.2.3.4')
  })
  it('n trusted hops: takes the n-th entry from the right, so a spoofed left-most hop is ignored', async () => {
    const { clientIp } = await import('../../../server/http/ip')
    expect(clientIp(req('6.6.6.6, 1.2.3.4, 10.0.0.1'), { NEXUS_TRUSTED_PROXY: '2' })).toBe('1.2.3.4')
    expect(clientIp(req('1.2.3.4'), { NEXUS_TRUSTED_PROXY: '2' })).toBe('10.0.0.9')
  })
  it('explicit none wins over VERCEL', async () => {
    const { clientIp } = await import('../../../server/http/ip')
    expect(clientIp(req('1.2.3.4'), { VERCEL: '1', NEXUS_TRUSTED_PROXY: 'none' })).toBe('10.0.0.9')
  })
})

describe('data residency fails closed', () => {
  it('EU / APAC without a configured database throw instead of using DATABASE_URL', async () => {
    const { getDb, isRegionConfigured, RegionNotConfiguredError } = await import('../../../server/platform/db')
    const saved = { eu: process.env.DATABASE_URL_EU, apac: process.env.DATABASE_URL_APAC, us: process.env.DATABASE_URL }
    delete process.env.DATABASE_URL_EU
    delete process.env.DATABASE_URL_APAC
    process.env.DATABASE_URL = 'postgresql://u@localhost:5432/never_used'
    try {
      expect(isRegionConfigured('eu')).toBe(false)
      expect(() => getDb('eu')).toThrow(RegionNotConfiguredError)
      expect(() => getDb('apac')).toThrow(/not configured/)
    } finally {
      process.env.DATABASE_URL_EU = saved.eu ?? ''
      process.env.DATABASE_URL_APAC = saved.apac ?? ''
      if (!saved.eu) delete process.env.DATABASE_URL_EU
      if (!saved.apac) delete process.env.DATABASE_URL_APAC
      if (saved.us) process.env.DATABASE_URL = saved.us
      else delete process.env.DATABASE_URL
    }
  })
})

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(ts|tsx|mjs|js)$/.test(name)) out.push(p)
  }
  return out
}

describe('schema changes live only in db/migrations', () => {
  it('no executable DDL in api/, server/, scripts/, shared/, db/seeds/', () => {
    const offenders: string[] = []
    for (const top of ['api', 'server', 'scripts', 'shared', 'db/seeds']) {
      for (const f of walk(join(process.cwd(), top))) {
        const src = readFileSync(f, 'utf8')
        // DDL inside a SQL template literal: sql`CREATE TABLE …` / `ALTER TABLE …`
        if (/`\s*(CREATE\s+(UNIQUE\s+)?(TABLE|INDEX)|ALTER\s+TABLE|DROP\s+(TABLE|INDEX|COLUMN))\b/i.test(src))
          offenders.push(f)
      }
    }
    expect(offenders).toEqual([])
  })

  it('migrations are ordered NNNN_name.sql and the baseline is additive / idempotent', async () => {
    const { listMigrations } = await import('../../../db/migrate')
    const m = listMigrations()
    expect(m[0].version).toBe('0000_baseline')
    expect(m.map((x) => x.version)).toEqual([...m.map((x) => x.version)].sort())
    const statements = m[0].sql
      .replace(/^--.*$/gm, '')
      .split(/;\s*\n/)
      .map((s) => s.trim())
      .filter(Boolean)
    expect(statements.length).toBeGreaterThan(200)
    for (const s of statements) {
      expect(s, s.slice(0, 80)).toMatch(/IF NOT EXISTS|ALTER COLUMN \w+ SET DEFAULT/i)
      expect(s).not.toMatch(/\bDROP\b|\bDELETE FROM\b|\bTRUNCATE\b/i)
    }
  })

  it('baseline carries the China edition schema (org_settings, notify channels, EACs, CCER, locales)', () => {
    const sql = readFileSync(join(process.cwd(), 'db/migrations/0000_baseline.sql'), 'utf8')
    for (const t of ['org_settings', 'org_notify_channels', 'energy_attribute_certificates', 'carbon_credits']) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${t}`)
    }
    expect(sql).toMatch(/ALTER TABLE IF EXISTS users ADD COLUMN IF NOT EXISTS locale TEXT/)
    expect(sql).toMatch(/webhook_url_enc TEXT NOT NULL/)
  })

  it('the runner refuses a remote database unless production CI or an explicit opt-in', async () => {
    const { assertMigrationTarget } = await import('../../../db/migrate')
    const remote = 'postgresql://postgres:pw@db.abcdefghijklmnop.supabase.co:5432/postgres?sslmode=require'
    expect(() => assertMigrationTarget(remote, {})).toThrow(/Refusing/)
    expect(() => assertMigrationTarget(remote, { NODE_ENV: 'production' })).not.toThrow()
    expect(() => assertMigrationTarget(remote, { NEXUS_ALLOW_REMOTE_DB: '1' })).not.toThrow()
    expect(() => assertMigrationTarget('postgresql://kick@localhost:5432/nexus_dev', {})).not.toThrow()
  })

  it('demo accounts can never be seeded with NODE_ENV=production', async () => {
    const { assertDemoAllowed } = await import('../../../db/seeds/demo/index')
    expect(() => assertDemoAllowed({ NODE_ENV: 'production' })).toThrow(/production/)
    expect(() => assertDemoAllowed({ NODE_ENV: 'development' })).not.toThrow()
  })

  it('no API route creates demo accounts or knows the demo password', () => {
    for (const f of [...walk(join(process.cwd(), 'api')), ...walk(join(process.cwd(), 'server'))]) {
      const src = readFileSync(f, 'utf8')
      expect(src, f).not.toMatch(/demo2026|admin@aeiforo\.com/)
    }
  })
})
