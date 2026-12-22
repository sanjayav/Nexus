/**
 * Public URLs printed into published reports (verification links, QR codes,
 * share links) come only from APP_BASE_URL — never from the request.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { appBaseUrl, DEV_APP_BASE_URL } from '../../../server/platform/appUrl'
import { AppError } from '../../../server/http/errors'

const prod = (APP_BASE_URL?: string) => ({ NODE_ENV: 'production', APP_BASE_URL })
const dev = (APP_BASE_URL?: string) => ({ NODE_ENV: 'development', APP_BASE_URL })

function refusal(env: Record<string, string | undefined>): AppError | null {
  try {
    appBaseUrl(env)
    return null
  } catch (e) {
    return e as AppError
  }
}

describe('appBaseUrl', () => {
  it('is required in production: unset → 503 config_missing', () => {
    const e = refusal(prod())
    expect(e).toBeInstanceOf(AppError)
    expect(e).toMatchObject({ status: 503, code: 'config_missing' })
    expect(refusal(prod('   '))).toMatchObject({ code: 'config_missing' })
  })

  it('must be https in production', () => {
    expect(refusal(prod('http://reports.example.cn'))).toMatchObject({ status: 503, code: 'config_missing' })
    expect(appBaseUrl(prod('https://reports.example.cn'))).toBe('https://reports.example.cn')
  })

  it('falls back to the Vite dev server outside production, and allows http there', () => {
    expect(appBaseUrl(dev())).toBe(DEV_APP_BASE_URL)
    expect(appBaseUrl(dev('http://localhost:4173/'))).toBe('http://localhost:4173')
  })

  it('strips trailing slashes and keeps a path prefix', () => {
    expect(appBaseUrl(prod('https://esg.example.com/'))).toBe('https://esg.example.com')
    expect(appBaseUrl(prod('https://example.com/nexus//'))).toBe('https://example.com/nexus')
  })

  it('refuses values that are not a bare origin', () => {
    for (const v of [
      'not a url',
      'https://a.example/?x=1',
      'https://a.example/#frag',
      'https://user:pw@a.example',
      'ftp://a.example',
    ]) {
      expect(refusal(prod(v)), v).toMatchObject({ code: 'config_missing' })
    }
  })

  it('takes no request: the Host / X-Forwarded-* headers cannot influence it', () => {
    // The signature is (env) only; a request-shaped argument is not consulted.
    expect(appBaseUrl.length).toBeLessThanOrEqual(1)
    const env = prod('https://reports.example.cn')
    const spoofed = { ...env, HOST: 'evil.example', HTTP_X_FORWARDED_HOST: 'evil.example' }
    expect(appBaseUrl(spoofed)).toBe('https://reports.example.cn')
  })

  it('no report publishing code reads the request host', () => {
    const root = join(__dirname, '../../..')
    const files = [
      'api/reports/index.ts',
      'server/reports/publish.ts',
      'server/reports/render.ts',
      'server/reports/pdf.tsx',
      // appUrl.ts itself documents the headers it refuses to read.
      ...readdirSync(join(root, 'server/reports'))
        .filter((f) => f !== 'appUrl.ts')
        .map((f) => `server/reports/${f}`),
    ]
    const hits = files.filter((f) =>
      /headers\.host|headers\[['"]host['"]\]|x-forwarded-(host|proto)/i.test(readFileSync(join(root, f), 'utf8')),
    )
    expect(hits).toEqual([])
  })
})
