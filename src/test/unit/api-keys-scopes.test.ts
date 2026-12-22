/**
 * POST /api/admin/api-keys — a key may only carry standard scopes, and never
 * a permission its creator does not hold. DB and auth are stubbed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeFakeSql, mockReq, mockRes, type FakeSql } from './fake-sql'

let fakeSql: FakeSql
let perms = new Set<string>()

vi.mock('../../../server/platform/db', async (orig) => ({ ...(await orig<object>()), getDb: () => fakeSql }))
// Kernel routes authenticate through server/auth/principal; the caller holds `perms`.
vi.mock('../../../server/auth/principal', async (orig) => {
  const { testPrincipal } = await import('./fake-principal')
  return {
    ...(await orig<object>()),
    authenticate: async () => ({
      ok: true as const,
      principal: testPrincipal({
        sub: '11111111-1111-4111-8111-111111111111',
        org: 'org-a',
        email: 'a@x.test',
        permissions: [...perms],
      }),
    }),
  }
})

beforeEach(() => {
  perms = new Set(['admin.users', 'data.view', 'reports.view'])
  fakeSql = makeFakeSql((q, values) => {
    if (q.startsWith('INSERT INTO api_keys')) {
      return [
        {
          id: 'k1',
          name: values[1],
          prefix: values[3],
          scopes: JSON.parse(String(values[4])),
          expires_at: null,
          last_used_at: null,
          is_active: true,
          created_at: '2026-11-05T00:00:00Z',
        },
      ]
    }
    return []
  })
})

async function post(body: unknown) {
  const { default: handler } = await import('../../../api/admin/api-keys')
  const res = mockRes()
  await handler(mockReq({ method: 'POST', body }), res)
  return res
}

describe('API key scopes', () => {
  it('refuses a scope outside the standard list', async () => {
    const res = await post({ name: 'x', scopes: ['admin.users'] })
    expect(res.statusCode).toBe(400)
    expect(fakeSql.calls.some((c) => c.q.startsWith('INSERT INTO api_keys'))).toBe(false)
  })

  it("refuses a standard scope the creator doesn't hold", async () => {
    const res = await post({ name: 'x', scopes: ['data.view', 'data.approve'] })
    expect(res.statusCode).toBe(403)
    expect(res.body).toMatchObject({ code: 'permission_escalation', scopes: ['data.approve'] })
    expect(fakeSql.calls.some((c) => c.q.startsWith('INSERT INTO api_keys'))).toBe(false)
  })

  it('creates a key with held standard scopes (deduplicated)', async () => {
    const res = await post({ name: 'ERP feed', scopes: ['data.view', 'reports.view', 'data.view'] })
    expect(res.statusCode).toBe(201)
    expect((res.body as { key: { scopes: string[] } }).key.scopes).toEqual(['data.view', 'reports.view'])
  })
})
