/**
 * Connector OAuth: the callback completes only in the browser that started the
 * flow (server/connectors/oauthState.ts). A link forwarded to a colleague
 * cannot attach their ERP account to the sender's organisation.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { invoke } from './pgHarness'

beforeAll(() => {
  process.env.JWT_SECRET = 'y'.repeat(48)
  process.env.APP_BASE_URL = 'http://localhost:5173'
})

describe('connector OAuth state binding', () => {
  it('the start cookie is HttpOnly, path-scoped and carries an HMAC of the state, not the state', async () => {
    const { oauthStateCookie, oauthStateBound } = await import('../../../server/connectors/oauthState')
    const cookie = oauthStateCookie('state-123')
    expect(cookie).toMatch(
      /^nexus_oauth_state=[A-Za-z0-9_-]{43}; Path=\/api\/connectors\/oauth; Max-Age=600; HttpOnly; SameSite=Lax/,
    )
    expect(cookie).not.toContain('state-123')
    const pair = cookie.split(';')[0] ?? ''
    expect(oauthStateBound('state-123', `a=1; ${pair}`)).toBe(true)
    expect(oauthStateBound('state-456', pair)).toBe(false)
    expect(oauthStateBound('state-123', undefined)).toBe(false)
    expect(oauthStateBound('state-123', `nexus_oauth_state=${'A'.repeat(43)}`)).toBe(false)
  })

  it('the callback refuses a state presented without the starting browser cookie', async () => {
    const { default: handler } = await import('../../../api/connectors/oauth/callback/[provider]')
    const r = await invoke(handler, { query: { provider: 'salesforce', code: 'abc', state: 'a'.repeat(48) } })
    expect(r.statusCode).toBe(302)
    expect(r.headers.location).toBe('http://localhost:5173/data/connectors?error=invalid_state')
  })
})
