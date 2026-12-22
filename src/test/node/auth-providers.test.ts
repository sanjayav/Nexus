/**
 * GET /api/auth/providers — the sign-in page offers mobile + SMS code only when
 * the deployment can actually send a code (server/notify/sms.ts).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { invoke } from './pgHarness'

async function providers() {
  const { default: handler } = await import('../../../api/auth/providers')
  return invoke(handler)
}

describe('GET /api/auth/providers', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('is public and reports phone sign-in outside production (demo sender)', async () => {
    vi.stubEnv('NODE_ENV', 'test')
    vi.stubEnv('SMS_PROVIDER', '')
    const r = await providers()
    expect(r.statusCode).toBe(200)
    expect(r.body).toEqual({ phone: true })
  })

  it('reports no phone sign-in in production without an SMS provider', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('SMS_PROVIDER', '')
    expect((await providers()).body).toEqual({ phone: false })
  })

  it('reports no phone sign-in when SMS_PROVIDER names a provider that does not exist', async () => {
    vi.stubEnv('NODE_ENV', 'test')
    vi.stubEnv('SMS_PROVIDER', 'nonexistent')
    expect((await providers()).body).toEqual({ phone: false })
  })

  it('answers only GET', async () => {
    const { default: handler } = await import('../../../api/auth/providers')
    expect((await invoke(handler, { method: 'POST' })).statusCode).toBe(405)
  })
})
