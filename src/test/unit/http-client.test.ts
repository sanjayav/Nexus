/**
 * The one HTTP client (src/lib/http/client.ts) and the session store it reads
 * (src/lib/session/session.ts): error contract, retries, auth, refresh,
 * trial expiry, timeouts and language negotiation.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { http, HttpResponse, delay } from 'msw'
import i18n from '../../i18n'
import { server } from '../server'

type Client = typeof import('../../lib/http/client')
type Session = typeof import('../../lib/session/session')

// Fresh modules per test: the client keeps single-flight refresh state.
let client: Client
let session: Session
beforeEach(async () => {
  vi.resetModules()
  session = await import('../../lib/session/session')
  client = await import('../../lib/http/client')
})
afterEach(async () => {
  await i18n.changeLanguage('en')
})

/** A JWT-shaped token whose `exp` is `secondsFromNow` ahead. */
function jwt(secondsFromNow: number): string {
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + secondsFromNow }))
  return `h.${payload}.s`
}

describe('request()', () => {
  it('returns parsed JSON and undefined for 204', async () => {
    server.use(
      http.get('/api/things', () => HttpResponse.json([{ id: 1 }])),
      http.delete('/api/things', () => new HttpResponse(null, { status: 204 })),
    )
    await expect(client.request('/things')).resolves.toEqual([{ id: 1 }])
    await expect(client.request('/things', { method: 'DELETE' })).resolves.toBeUndefined()
  })

  it('refuses paths that repeat the /api prefix', async () => {
    await expect(client.request('/api/things')).rejects.toThrow(/relative to \/api/)
  })

  it('serialises json bodies and query params, skipping nulls', async () => {
    let seen: { url: string; type: string | null; body: unknown } | null = null
    server.use(
      http.post('/api/things', async ({ request }) => {
        seen = { url: request.url, type: request.headers.get('content-type'), body: await request.json() }
        return HttpResponse.json({ ok: true })
      }),
    )
    await client.request('/things', { method: 'POST', json: { a: 1 }, query: { view: 'x', skip: null, n: 2 } })
    expect(seen).toEqual({
      url: 'http://localhost:3000/api/things?view=x&n=2',
      type: 'application/json',
      body: { a: 1 },
    })
  })

  it('maps the server error contract to ApiError', async () => {
    server.use(
      http.post('/api/things', () =>
        HttpResponse.json(
          { error: 'Name taken', code: 'duplicate_name', requestId: 'req-1', field: 'name' },
          { status: 409 },
        ),
      ),
    )
    const err = await client.request('/things', { method: 'POST', json: {} }).catch((e: unknown) => e)
    expect(client.isApiError(err)).toBe(true)
    expect(err).toMatchObject({
      status: 409,
      code: 'duplicate_name',
      message: 'Name taken',
      requestId: 'req-1',
      details: { field: 'name' },
    })
    expect((err as InstanceType<Client['ApiError']>).isClientError).toBe(true)
  })

  it('falls back to a status code and X-Request-Id for non-JSON errors', async () => {
    server.use(
      http.get(
        '/api/things',
        () => new HttpResponse('<html>bad gateway</html>', { status: 404, headers: { 'X-Request-Id': 'req-9' } }),
      ),
    )
    const err = await client.request('/things').catch((e: unknown) => e)
    expect(err).toMatchObject({ status: 404, code: 'not_found', requestId: 'req-9' })
  })

  it('retries idempotent GETs on 503 but never retries writes', async () => {
    let gets = 0
    let posts = 0
    server.use(
      http.get('/api/flaky', () =>
        ++gets < 3 ? new HttpResponse(null, { status: 503 }) : HttpResponse.json({ ok: true }),
      ),
      http.post('/api/flaky', () => {
        posts++
        return new HttpResponse(null, { status: 503 })
      }),
    )
    await expect(client.request('/flaky')).resolves.toEqual({ ok: true })
    expect(gets).toBe(3)
    await expect(client.request('/flaky', { method: 'POST', json: {} })).rejects.toMatchObject({ status: 503 })
    expect(posts).toBe(1)
  })

  it('never retries 4xx', async () => {
    let calls = 0
    server.use(
      http.get('/api/missing', () => {
        calls++
        return HttpResponse.json({ error: 'Not here' }, { status: 404 })
      }),
    )
    await expect(client.request('/missing')).rejects.toMatchObject({ status: 404 })
    expect(calls).toBe(1)
  })

  it('times out with a typed error', async () => {
    server.use(
      http.get('/api/slow', async () => {
        await delay(200)
        return HttpResponse.json({})
      }),
    )
    await expect(client.request('/slow', { timeoutMs: 20, retries: 0 })).rejects.toMatchObject({
      status: 0,
      code: 'timeout',
    })
  })

  it('reports invalid JSON as invalid_response', async () => {
    server.use(http.get('/api/garbled', () => new HttpResponse('{not json', { status: 200 })))
    await expect(client.request('/garbled')).rejects.toMatchObject({ code: 'invalid_response' })
  })

  it('sends Accept-Language for the active UI language', async () => {
    const langs: Array<string | null> = []
    server.use(
      http.get('/api/lang', ({ request }) => {
        langs.push(request.headers.get('accept-language'))
        return HttpResponse.json({})
      }),
    )
    await client.request('/lang')
    await i18n.changeLanguage('zh')
    await client.request('/lang')
    expect(langs).toEqual(['en', 'zh-CN'])
  })
})

describe('auth', () => {
  it('sends the session token, and none when auth is false', async () => {
    session.setToken('tok-1')
    const seen: Array<string | null> = []
    server.use(
      http.get('/api/me', ({ request }) => {
        seen.push(request.headers.get('authorization'))
        return HttpResponse.json({})
      }),
    )
    await client.request('/me')
    await client.request('/me', { auth: false })
    expect(seen).toEqual(['Bearer tok-1', null])
  })

  it('on 401 refreshes once and replays the request with the new token', async () => {
    session.setToken('old')
    let refreshes = 0
    server.use(
      http.post('/api/auth/refresh', () => {
        refreshes++
        return HttpResponse.json({ token: 'new', expiresAt: new Date(Date.now() + 12 * 3600_000).toISOString() })
      }),
      http.get('/api/data', ({ request }) =>
        request.headers.get('authorization') === 'Bearer new'
          ? HttpResponse.json({ ok: true })
          : HttpResponse.json({ error: 'expired' }, { status: 401 }),
      ),
    )
    await expect(client.request('/data')).resolves.toEqual({ ok: true })
    expect(refreshes).toBe(1)
    expect(session.getToken()).toBe('new')
  })

  it('refreshes in the background when the token is about to expire', async () => {
    session.setToken(jwt(10 * 60))
    const fresh = jwt(12 * 3600)
    let refreshed = 0
    server.use(
      http.post('/api/auth/refresh', () => {
        refreshed++
        return HttpResponse.json({ token: fresh, expiresAt: new Date(Date.now() + 12 * 3600_000).toISOString() })
      }),
      http.get('/api/data', () => HttpResponse.json({ ok: true })),
    )
    await client.request('/data')
    await vi.waitFor(() => expect(session.getToken()).toBe(fresh))
    expect(refreshed).toBe(1)
  })

  it('leaves a token with plenty of time left alone', async () => {
    const token = jwt(6 * 3600)
    session.setToken(token)
    const refresh = vi.fn(() => HttpResponse.json({}))
    server.use(
      http.post('/api/auth/refresh', refresh),
      http.get('/api/data', () => HttpResponse.json({ ok: true })),
    )
    await client.request('/data')
    expect(refresh).not.toHaveBeenCalled()
    expect(session.getToken()).toBe(token)
  })

  it('ends the session as expired when refresh is unavailable', async () => {
    session.setToken('old')
    session.writeStoredUser({ id: 'u1' })
    const ended = vi.fn()
    session.onSessionEnd(ended)
    server.use(
      http.post('/api/auth/refresh', () => new HttpResponse(null, { status: 404 })),
      http.get('/api/data', () => HttpResponse.json({ error: 'expired' }, { status: 401 })),
    )
    await expect(client.request('/data')).rejects.toMatchObject({ status: 401, code: 'session_expired' })
    expect(ended).toHaveBeenCalledWith('expired')
    expect(session.getToken()).toBeNull()
    expect(session.readStoredUser()).toBeNull()
  })

  it('does not treat a failed sign-in (401 on /auth/*) as session expiry', async () => {
    session.setToken('still-valid')
    server.use(
      http.post('/api/auth/mfa', () =>
        HttpResponse.json({ error: 'Wrong code', code: 'invalid_code' }, { status: 401 }),
      ),
    )
    await expect(client.request('/auth/mfa', { method: 'POST', json: {} })).rejects.toMatchObject({
      code: 'invalid_code',
    })
    expect(session.getToken()).toBe('still-valid')
  })
})

describe('402 trial expiry', () => {
  it('emits trial_expired with the end date and request id', async () => {
    const listener = vi.fn()
    const off = client.onHttpEvent('trial_expired', listener)
    server.use(
      http.post('/api/things', () =>
        HttpResponse.json(
          { error: 'Trial ended', code: 'trial_expired', trialEndsAt: '2026-12-01T00:00:00Z', requestId: 'r-2' },
          { status: 402 },
        ),
      ),
    )
    await expect(client.request('/things', { method: 'POST', json: {} })).rejects.toMatchObject({
      status: 402,
      code: 'trial_expired',
    })
    expect(listener).toHaveBeenCalledWith({ trialEndsAt: '2026-12-01T00:00:00Z', requestId: 'r-2' })
    off()
  })
})

describe('errors helpers', () => {
  it('detects unconfigured integrations', () => {
    const e = new client.ApiError({ status: 503, code: 'smtp_not_configured', message: 'SMTP not configured' })
    expect(client.isUnconfiguredError(e)).toBe(true)
    expect(client.isUnconfiguredError(new client.ApiError({ status: 500, code: 'internal', message: 'x' }))).toBe(false)
  })

  it('gives a message for any thrown value', () => {
    expect(client.errorMessage(new Error('boom'))).toBe('boom')
    expect(client.errorMessage('plain')).toBe('plain')
    expect(client.errorMessage(undefined)).toBeTruthy()
  })
})

describe('session store', () => {
  it('reads the JWT expiry', () => {
    const token = jwt(3600)
    session.setToken(token)
    const exp = session.tokenExpiresAt()
    expect(exp).not.toBeNull()
    expect(Math.abs((exp ?? 0) - (Date.now() + 3600_000))).toBeLessThan(2000)
    expect(session.tokenExpiresAt('not-a-jwt')).toBeNull()
  })

  it('drops a cached user that has no token', () => {
    session.writeStoredUser({ id: 'u1' })
    expect(session.readStoredUser()).toBeNull()
    session.setToken('t')
    session.writeStoredUser({ id: 'u1' })
    expect(session.readStoredUser()).toEqual({ id: 'u1' })
  })

  it('notifies listeners once per sign-out and lets them unsubscribe', () => {
    session.setToken('t')
    const a = vi.fn()
    const off = session.onSessionEnd(a)
    session.endSession('signed_out')
    expect(a).toHaveBeenCalledWith('signed_out')
    off()
    session.endSession('signed_out')
    expect(a).toHaveBeenCalledTimes(1)
    expect(session.hasToken()).toBe(false)
  })
})
