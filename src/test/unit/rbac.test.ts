import {
  ROLE_CATALOG,
  resolveRole,
  resolvePermissions,
  homeRouteFor,
  hasPermission,
  canAccessRoute,
  type PlatformRole,
} from '../../lib/rbac'
import type { User } from '../../lib/session'

function userWith(roles: string[], permissions: string[] = []): User {
  return {
    email: 'x@y.com',
    name: 'X',
    // `role` (legacy short code) is consulted by resolveRole AFTER roles[]. Cast
    // to satisfy the Role union — tests deliberately use unknown values too.
    role: 'AUTO',
    tenantId: 't1',
    roles,
    permissions,
  }
}

describe('RBAC — ROLE_CATALOG completeness', () => {
  const expectedRoles: PlatformRole[] = [
    'platform_admin',
    'group_sustainability_officer',
    'subsidiary_lead',
    'plant_manager',
    'data_contributor',
    'narrative_owner',
    'auditor',
  ]

  it('exposes every PlatformRole', () => {
    expectedRoles.forEach((r) => {
      expect(ROLE_CATALOG[r]).toBeDefined()
      expect(ROLE_CATALOG[r].slug).toBe(r)
    })
  })

  it('every role has at least one permission', () => {
    expectedRoles.forEach((r) => {
      expect(ROLE_CATALOG[r].permissions.length).toBeGreaterThan(0)
    })
  })

  it('platform_admin has admin.org + admin.users', () => {
    expect(ROLE_CATALOG.platform_admin.permissions).toContain('admin.org')
    expect(ROLE_CATALOG.platform_admin.permissions).toContain('admin.users')
  })

  it('auditor has audit.view but not admin.users', () => {
    expect(ROLE_CATALOG.auditor.permissions).toContain('audit.view')
    expect(ROLE_CATALOG.auditor.permissions).not.toContain('admin.users')
  })
})

describe('resolveRole', () => {
  it('returns data_contributor for null user', () => {
    expect(resolveRole(null)).toBe('data_contributor')
    expect(resolveRole(undefined)).toBe('data_contributor')
  })

  it('maps legacy "admin" slug to platform_admin', () => {
    expect(resolveRole(userWith(['admin']))).toBe('platform_admin')
  })

  it('maps legacy team-lead / analyst slugs to the canonical roles', () => {
    expect(resolveRole(userWith(['team-lead']))).toBe('subsidiary_lead')
    expect(resolveRole(userWith(['analyst']))).toBe('plant_manager')
  })

  it('prefers the server-sent primaryRole', () => {
    const u = { ...userWith(['data_contributor', 'platform_admin']), primaryRole: 'platform_admin' } as User
    expect(resolveRole(u)).toBe('platform_admin')
  })

  it('picks the most senior role when several are held', () => {
    expect(resolveRole(userWith(['data_contributor', 'group_sustainability_officer']))).toBe(
      'group_sustainability_officer',
    )
  })

  it('shows next-phase roles with the nearest existing persona', () => {
    expect(resolveRole(userWith(['report_owner']))).toBe('group_sustainability_officer')
    expect(resolveRole(userWith(['section_author']))).toBe('narrative_owner')
    expect(resolveRole(userWith(['board_signatory']))).toBe('auditor')
  })

  it('passes through canonical platform_admin slug', () => {
    expect(resolveRole(userWith(['platform_admin']))).toBe('platform_admin')
  })

  it('falls back to data_contributor for unknown slug', () => {
    expect(resolveRole(userWith(['gardener']))).toBe('data_contributor')
  })
})

describe('homeRouteFor', () => {
  it('uses the server-sent homeRoute when present', () => {
    expect(homeRouteFor({ ...userWith(['platform_admin']), homeRoute: '/custom' } as User)).toBe('/custom')
  })

  it('returns /login for null', () => {
    expect(homeRouteFor(null)).toBe('/login')
  })

  const cases: Array<[PlatformRole, string]> = [
    // Every tenant persona lands on `/`, which renders that persona's home.
    ['platform_admin', '/'],
    ['group_sustainability_officer', '/'],
    ['subsidiary_lead', '/'],
    ['plant_manager', '/'],
    ['data_contributor', '/'],
    ['narrative_owner', '/'],
    ['auditor', '/'],
  ]

  cases.forEach(([role, route]) => {
    it(`${role} → ${route}`, () => {
      expect(homeRouteFor(userWith([role]))).toBe(route)
    })
  })
})

describe('resolvePermissions', () => {
  it('returns user.permissions when present', () => {
    const perms = ['custom.do.x']
    expect(resolvePermissions(userWith(['data_contributor'], perms))).toEqual(perms)
  })

  it('never infers permissions from a role slug (server payload only)', () => {
    expect(resolvePermissions(userWith(['platform_admin']))).toEqual([])
  })

  it('returns [] for null user', () => {
    expect(resolvePermissions(null)).toEqual([])
  })
})

describe('hasPermission / canAccessRoute', () => {
  it('hasPermission denies everything when permissions are empty', () => {
    expect(hasPermission([], 'anything.you.want')).toBe(false)
    expect(hasPermission([], 'dashboard.view')).toBe(false)
  })

  it('canAccessRoute denies every route when permissions are empty', () => {
    expect(canAccessRoute([], '/totally/unknown')).toBe(false)
    expect(canAccessRoute([], '/admin/users')).toBe(false)
  })

  it('hasPermission requires exact match otherwise', () => {
    expect(hasPermission(['dashboard.view'], 'dashboard.view')).toBe(true)
    expect(hasPermission(['dashboard.view'], 'admin.users')).toBe(false)
  })

  it('canAccessRoute uses longest-prefix match', () => {
    const perms = ['workflow.approve']
    expect(canAccessRoute(perms, '/workflow/approval')).toBe(true)
    expect(canAccessRoute(perms, '/workflow/review')).toBe(false)
  })

  it('canAccessRoute allows unmapped routes through', () => {
    expect(canAccessRoute(['only.one'], '/totally/unknown')).toBe(true)
  })
})
