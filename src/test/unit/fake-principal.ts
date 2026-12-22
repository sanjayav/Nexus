/**
 * A signed-in caller for unit tests of kernel routes (server/http/route.ts)
 * without a database. Use inside a vi.mock factory:
 *
 *   vi.mock('../../../server/auth/principal', async orig => {
 *     const { principalModule } = await import('./fake-principal')
 *     return principalModule(await orig(), { org: 'org-a', permissions: ['reports.create'] })
 *   })
 */
import type { Principal } from '../../../server/auth/principal'

export function testPrincipal(
  over: Partial<Omit<Principal, 'permissions' | 'roleSlugs'>> & { permissions?: string[]; roleSlugs?: string[] } = {},
): Principal {
  const sub = over.sub ?? '55555555-5555-4555-8555-555555555555'
  return {
    kind: 'user',
    sub,
    userId: over.userId === undefined ? sub : over.userId,
    org: over.org ?? 'org-a',
    email: over.email ?? 'u@x.test',
    org_region: over.org_region ?? 'us',
    isOperator: over.isOperator ?? false,
    locale: over.locale ?? null,
    market: over.market ?? null,
    readOnly: over.readOnly ?? null,
    session: over.session ?? null,
    permissions: new Set(over.permissions ?? []),
    roleSlugs: new Set(over.roleSlugs ?? []),
  }
}

/** The principal module with authenticate() answering a fixed caller (or `null` → 401). */
export function principalModule<M extends object>(actual: M, over: Parameters<typeof testPrincipal>[0] | null = {}) {
  return {
    ...actual,
    authenticate: async () =>
      over === null
        ? { ok: false as const, reason: 'missing' as const }
        : { ok: true as const, principal: testPrincipal(over) },
  }
}
