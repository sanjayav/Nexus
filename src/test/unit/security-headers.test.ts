/**
 * vercel.json: deployment region and the security headers served with the
 * SPA and the API. The CSP allows inline scripts only by hash, so changing the
 * inline script in index.html must come with a new hash here.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

const root = join(__dirname, '..', '..', '..')
interface VercelConfig {
  regions: string[]
  functions: Record<string, { includeFiles?: string; maxDuration?: number }>
  headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>
}
const vercel = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')) as VercelConfig
const all = vercel.headers.find((h) => h.source === '/(.*)')?.headers ?? []
const header = (k: string) => all.find((h) => h.key.toLowerCase() === k.toLowerCase())?.value ?? ''
const csp = new Map(
  header('Content-Security-Policy')
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean)
    .map((d) => {
      const [name, ...values] = d.split(/\s+/)
      return [name, values] as const
    }),
)

describe('vercel.json', () => {
  it('runs functions in Singapore, next to the primary database', () => {
    expect(vercel.regions).toEqual(['sin1'])
  })

  it('sends the security headers on every path', () => {
    expect(header('Strict-Transport-Security')).toMatch(/max-age=\d{8,}; includeSubDomains/)
    expect(header('X-Frame-Options')).toBe('DENY')
    expect(header('X-Content-Type-Options')).toBe('nosniff')
    expect(header('Referrer-Policy')).toBe('strict-origin-when-cross-origin')
    expect(header('Permissions-Policy')).toContain('camera=()')
  })

  it('CSP: self by default, no frames around the app, no plugins', () => {
    expect(csp.get('default-src')).toEqual(["'self'"])
    expect(csp.get('frame-ancestors')).toEqual(["'none'"])
    expect(csp.get('object-src')).toEqual(["'none'"])
    expect(csp.get('script-src')).not.toContain("'unsafe-inline'")
    expect(csp.get('script-src')).not.toContain("'unsafe-eval'")
    for (const origin of [
      'https://*.supabase.co',
      'https://*.liveblocks.io',
      'wss://*.liveblocks.io',
      'https://*.ingest.sentry.io',
    ]) {
      expect(csp.get('connect-src')).toContain(origin)
    }
  })

  it('CSP script-src carries the hash of every inline script in index.html', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8')
    const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1])
    expect(inline.length).toBeGreaterThan(0)
    for (const body of inline) {
      const hash = `'sha256-${createHash('sha256').update(body).digest('base64')}'`
      expect(
        csp.get('script-src'),
        'update the hash in vercel.json after editing the inline script in index.html',
      ).toContain(hash)
    }
  })

  it('ships the CJK report fonts only with the function that renders PDFs', () => {
    const withFonts = Object.entries(vercel.functions)
      .filter(([, f]) => f.includeFiles?.includes('_fonts'))
      .map(([k]) => k)
    expect(withFonts).toEqual(['api/reports/index.ts'])
  })
})
