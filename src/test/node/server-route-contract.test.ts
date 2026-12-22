/**
 * Structural gates for the HTTP layer (server/http):
 *   - every api/ route file is built with defineRoute / route(), except the
 *     documented exceptions below;
 *   - no route or server module writes a raw exception message into a response;
 *   - every literal error code has an en + zh message (server/i18n/errors.ts);
 *   - public (unauthenticated) endpoints are an explicit list;
 *   - each endpoint's metadata is consistent (permissions are known keys).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { ERRORS_EN, DUPLICATE_ERROR_KEYS } from '../../../server/i18n/errors'
import { hasMessage } from '../../../server/i18n/messages'
import { PERMISSIONS, PLATFORM_PERMISSIONS } from '../../../shared/access'

const ROOT = process.cwd()

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) {
      if (name === '_fonts' || name === 'node_modules') continue
      walk(p, out)
    } else if (/\.tsx?$/.test(name)) out.push(p)
  }
  return out
}

const rel = (f: string) => relative(ROOT, f).split('\\').join('/')
const routeFiles = walk(join(ROOT, 'api')).filter(
  (f) =>
    !rel(f)
      .split('/')
      .some((seg) => seg.startsWith('_')),
)
const serverFiles = walk(join(ROOT, 'server'))

/**
 * Route files that do not use defineRoute, and why. SCIM answers in the SCIM
 * error schema (RFC 7644 §3.12) to identity providers, so it keeps its own
 * responder (server/auth/scim.ts) — which still never echoes exception text.
 */
const EXCEPTIONS: Record<string, string> = {
  'api/scim/v2/Users/index.ts': 'SCIM protocol errors (RFC 7644)',
  'api/scim/v2/Users/[id].ts': 'SCIM protocol errors (RFC 7644)',
  'api/scim/v2/ResourceTypes.ts': 'SCIM discovery document',
  'api/scim/v2/Schemas.ts': 'SCIM discovery document',
  'api/scim/v2/ServiceProviderConfig.ts': 'SCIM discovery document',
}

/** Endpoints anyone may call. Adding one is a security decision: list it here. */
const PUBLIC_ENDPOINTS = new Set([
  'GET api/health.ts',
  'POST api/auth/login.ts',
  'POST api/auth/register.ts',
  'GET api/auth/register.ts',
  'POST api/auth/forgot-password.ts',
  'POST api/auth/reset-password.ts',
  'POST api/auth/signup.ts',
  'POST api/auth/otp.ts',
  'POST api/auth/mfa/verify.ts',
  'GET api/auth/providers.ts',
  // The read-only public demo: persona list and one-click demo session (server/auth/demo.ts).
  'GET api/auth/demo.ts',
  'POST api/auth/demo.ts',
  'GET api/auth/sso/discover.ts',
  'POST api/auth/sso/initiate.ts',
  'GET api/auth/sso/callback.ts',
  'POST api/auth/sso/exchange.ts',
  'GET api/connectors/oauth/callback/[provider].ts',
  'GET api/invitations.ts',
  'POST api/invitations.ts',
  'GET api/org.ts',
  'POST api/org.ts',
  // Mixed URLs: token-gated public entries (QR-code verify / share links; ticketed evidence
  // downloads) dispatched as-is, every other entry authenticates first (server/http/session.ts).
  'GET api/reports/index.ts',
  'POST api/reports/index.ts',
  'GET api/workflow/index.ts',
  'POST api/workflow/index.ts',
])

describe('every route goes through the HTTP kernel', () => {
  it('route files export defineRoute(...) / route(...) unless listed as an exception', () => {
    const offenders = routeFiles
      .filter((f) => !(rel(f) in EXCEPTIONS))
      .filter((f) => !/export default (defineRoute|route)\(/.test(readFileSync(f, 'utf8')))
      .map(rel)
    expect(offenders).toEqual([])
  })

  it('every exception still exists (the list does not rot)', () => {
    for (const f of Object.keys(EXCEPTIONS)) expect(routeFiles.map(rel)).toContain(f)
  })

  it('route files do not hand-roll authentication, CORS or error responses', () => {
    const offenders: string[] = []
    for (const f of routeFiles) {
      if (rel(f) in EXCEPTIONS) continue
      const src = readFileSync(f, 'utf8')
      if (/(?<![.\w])(requireSession|requirePermission|requireOperator|verifyToken|cors)\s*\(/.test(src))
        offenders.push(`${rel(f)}: manual auth/cors`)
      if (/res\.status\(\s*[45]\d\d\s*\)/.test(src)) offenders.push(`${rel(f)}: manual error status`)
    }
    expect(offenders).toEqual([])
  })
})

describe('no raw error text reaches a client', () => {
  // `.message` of a caught value inside a response or an error field.
  const ECHO = [
    /\.json\([^)]*\b(?:e|err|error|ex)\.message/,
    /\berror:\s*(?:`[^`]*\$\{)?\s*(?:e|err|error|ex)\s+instanceof\s+Error\s*\?\s*(?:e|err|error|ex)\.message/,
    /\berror:\s*(?:e|err|error|ex)\.message\b/,
    /\berror:\s*String\((?:e|err|error|ex)\)/,
  ]
  it('no route file or server module echoes an exception message', () => {
    const offenders: string[] = []
    for (const f of [...routeFiles, ...serverFiles]) {
      const lines = readFileSync(f, 'utf8').split('\n')
      lines.forEach((line, i) => {
        if (ECHO.some((re) => re.test(line))) offenders.push(`${rel(f)}:${i + 1}`)
      })
    }
    expect(offenders).toEqual([])
  })
})

describe('error codes are translated', () => {
  const CODE_RE = [/new AppError\(\s*\d{3}\s*,\s*'([a-z0-9_]+)'/g, /httpError\.\w+\(\s*'([a-z0-9_]+)'/g]
  it('every literal error code has an error.<code> message (en; zh parity is typed)', () => {
    const missing = new Set<string>()
    for (const f of [...routeFiles, ...serverFiles]) {
      const src = readFileSync(f, 'utf8')
      for (const re of CODE_RE) {
        for (const m of src.matchAll(re)) {
          // A wire code kept for compatibility may carry its message under another key.
          const call = src.slice(m.index, src.indexOf(')', m.index + m[0].length) + 1)
          const key = /messageKey:\s*'([^']+)'/.exec(call)?.[1] ?? `error.${m[1]}`
          if (!(key in ERRORS_EN) && !hasMessage(key)) missing.add(`${m[1]} → ${key} (${rel(f)})`)
        }
      }
    }
    expect([...missing]).toEqual([])
  })
  it('no code is defined in two area catalogues', () => {
    expect(DUPLICATE_ERROR_KEYS).toEqual([])
  })
})

describe('endpoint metadata', () => {
  const known = new Set<string>([...PERMISSIONS, ...PLATFORM_PERMISSIONS])

  it('public endpoints are exactly the reviewed list; permissions are known keys', async () => {
    const publicSeen: string[] = []
    const unknownPerms: string[] = []
    for (const f of routeFiles) {
      if (rel(f) in EXCEPTIONS) continue
      const mod = (await import(f)) as {
        default?: { meta?: { endpoints: Array<{ method: string; auth: string; permissions: readonly string[] }> } }
      }
      const meta = mod.default?.meta
      expect(meta, rel(f)).toBeDefined()
      for (const e of meta?.endpoints ?? []) {
        if (e.auth === 'public') publicSeen.push(`${e.method} ${rel(f)}`)
        for (const p of e.permissions) if (!known.has(p)) unknownPerms.push(`${rel(f)} ${e.method}: ${p}`)
      }
    }
    expect(unknownPerms).toEqual([])
    expect(publicSeen.filter((e) => !PUBLIC_ENDPOINTS.has(e))).toEqual([])
  }, 120_000)
})
