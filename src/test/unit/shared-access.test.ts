/**
 * shared/access — the one permission vocabulary. Guards that API and SPA use
 * only names that exist, that grants are bounded, and that the catalogue keeps
 * platform permissions out of every tenant role.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  PERMISSIONS,
  TENANT_PERMISSIONS,
  PLATFORM_PERMISSIONS,
  SYSTEM_ROLES,
  TENANT_ROLE_SLUGS,
  LEGACY_ROLE_SLUGS,
  canonicalRoleSlug,
  canGrantRole,
  hasPermission,
  hasOrgWideScope,
  highestRank,
  primaryRole,
  ROUTE_PERMISSIONS,
  canAccessRoute,
  isPermission,
  isPublicAppRoute,
  isTenantMember,
} from '../../../shared/access'

const ROOT = process.cwd()

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p)
  }
  return out
}

describe('permission catalogue', () => {
  it('names are unique resource.action keys', () => {
    expect(new Set(PERMISSIONS).size).toBe(PERMISSIONS.length)
    for (const p of PERMISSIONS) expect(p).toMatch(/^[a-z]+\.[a-z_]+$/)
  })

  it('tenant and platform scopes partition the catalogue', () => {
    expect(TENANT_PERMISSIONS.length + PLATFORM_PERMISSIONS.length).toBe(PERMISSIONS.length)
    expect(PLATFORM_PERMISSIONS).toEqual(expect.arrayContaining(['platform.emission_factors', 'platform.tenants']))
  })

  // Source-text scan of api/ and server/; the authoritative check reads the registries and
  // route metadata themselves: src/test/node/permission-catalogue.test.ts.
  it('every permission the API checks exists in the catalogue', () => {
    const used = new Set<string>()
    for (const f of [...walk(join(ROOT, 'api')), ...walk(join(ROOT, 'server'))]) {
      const src = readFileSync(f, 'utf8')
      for (const m of src.matchAll(/requirePermission\(\s*req,\s*res,\s*([^)]*)\)/g)) {
        for (const k of m[1].matchAll(/'([a-z]+\.[a-z_]+)'/g)) used.add(k[1])
      }
      for (const m of src.matchAll(/permissions\.has\('([a-z]+\.[a-z_]+)'\)/g)) used.add(m[1])
      // Kernel routes (server/http/route.ts): endpoint `permission:` metadata and in-handler ctx.can().
      for (const m of src.matchAll(/permission:\s*'([a-z]+\.[a-z_]+)'/g)) used.add(m[1])
      for (const m of src.matchAll(/\bcan\('([a-z]+\.[a-z_]+)'\)/g)) used.add(m[1])
    }
    expect(used.size).toBeGreaterThan(10)
    for (const k of used) expect(isPermission(k), `api uses unknown permission ${k}`).toBe(true)
  })

  it('every permission the SPA checks exists in the catalogue', () => {
    const used = new Set<string>()
    for (const f of walk(join(ROOT, 'src'))) {
      const src = readFileSync(f, 'utf8')
      for (const m of src.matchAll(/has(?:Any)?Permission\([^,]+,\s*(\[[^\]]*\]|'[^']+')/g)) {
        for (const k of m[1].matchAll(/'([a-z]+\.[a-z_]+)'/g)) used.add(k[1])
      }
    }
    for (const k of Object.values(ROUTE_PERMISSIONS)) used.add(k)
    expect(used.size).toBeGreaterThan(5)
    for (const k of used) expect(isPermission(k), `src uses unknown permission ${k}`).toBe(true)
  })
})

describe('role catalogue', () => {
  it('contains the existing roles plus the next-phase ones', () => {
    for (const s of [
      'platform_admin',
      'group_sustainability_officer',
      'subsidiary_lead',
      'plant_manager',
      'data_contributor',
      'narrative_owner',
      'auditor',
      'viewer',
      'platform_operator',
      'report_owner',
      'section_author',
      'board_signatory',
    ]) {
      expect(SYSTEM_ROLES[s as keyof typeof SYSTEM_ROLES]?.slug).toBe(s)
    }
  })

  it('only references known permissions', () => {
    for (const r of Object.values(SYSTEM_ROLES))
      for (const p of r.permissions) expect(isPermission(p), `${r.slug}:${p}`).toBe(true)
  })

  it('no tenant role carries a platform permission; platform_operator is outside tenants', () => {
    for (const s of TENANT_ROLE_SLUGS) {
      for (const p of SYSTEM_ROLES[s].permissions) expect(PLATFORM_PERMISSIONS).not.toContain(p)
    }
    expect(TENANT_ROLE_SLUGS).not.toContain('platform_operator')
    expect(SYSTEM_ROLES.platform_operator.scope).toBe('platform')
  })

  it('platform_admin holds every tenant permission', () => {
    expect([...SYSTEM_ROLES.platform_admin.permissions].sort()).toEqual([...TENANT_PERMISSIONS].sort())
  })

  it('every role that opens analytics or the roll-up can read the assignment list they are computed from', () => {
    // GET /api/org?view=assignments needs workflow.view; /analytics, /aggregator and the
    // report pipeline strip are built from it (a board signatory once got 403 there).
    for (const s of TENANT_ROLE_SLUGS) {
      const perms = SYSTEM_ROLES[s].permissions
      if (perms.includes('analytics.view') || perms.includes('aggregator.view'))
        expect(perms, s).toContain('workflow.view')
    }
  })

  it('sensible defaults for next-phase roles', () => {
    expect(SYSTEM_ROLES.board_signatory.permissions).toContain('reports.signoff')
    expect(SYSTEM_ROLES.board_signatory.permissions).not.toContain('data.enter')
    expect(SYSTEM_ROLES.board_signatory.permissions.some((p) => /^workflow\.(review|approve)$/.test(p))).toBe(false)
    expect(SYSTEM_ROLES.section_author.permissions).toContain('reports.author')
    expect(SYSTEM_ROLES.section_author.permissions).not.toContain('workflow.approve')
    expect(SYSTEM_ROLES.report_owner.permissions).toContain('reports.publish')
    expect(SYSTEM_ROLES.report_owner.permissions).not.toContain('workflow.approve')
    expect(
      SYSTEM_ROLES.auditor.permissions.some(
        (p) => /\.(enter|upload|approve|review|publish)$/.test(p) || p.startsWith('admin.'),
      ),
    ).toBe(false)
  })

  it('legacy slugs map to canonical roles', () => {
    expect(canonicalRoleSlug('admin')).toBe('platform_admin')
    expect(canonicalRoleSlug('team-lead')).toBe('subsidiary_lead')
    expect(canonicalRoleSlug('analyst')).toBe('plant_manager')
    expect(canonicalRoleSlug('viewer')).toBe('viewer')
    expect(canonicalRoleSlug('my-custom')).toBeNull()
    expect(Object.keys(LEGACY_ROLE_SLUGS)).toEqual(['admin', 'team-lead', 'analyst'])
  })

  it('migration 0002 uses the same legacy map and ranks', () => {
    const sql = readFileSync(join(ROOT, 'db/migrations/0002_access_unification.sql'), 'utf8')
    for (const [legacy, canonical] of Object.entries(LEGACY_ROLE_SLUGS))
      expect(sql).toContain(`('${legacy}', '${canonical}'`)
    for (const r of Object.values(SYSTEM_ROLES)) {
      if (r.scope === 'tenant') expect(sql, r.slug).toContain(`WHEN '${r.slug}' THEN ${r.rank}`)
    }
  })

  it('primaryRole / rank / scope helpers', () => {
    expect(primaryRole(['data_contributor', 'group_sustainability_officer'])?.slug).toBe('group_sustainability_officer')
    expect(primaryRole(['custom'])).toBeNull()
    expect(highestRank(['team-lead'])).toBe(SYSTEM_ROLES.subsidiary_lead.rank)
    expect(hasOrgWideScope(['subsidiary_lead'])).toBe(false)
    expect(hasOrgWideScope(['group_sustainability_officer'])).toBe(true)
  })
})

describe('deny by default', () => {
  it('empty or missing permissions grant nothing', () => {
    expect(hasPermission([], 'dashboard.view')).toBe(false)
    expect(hasPermission(null, 'dashboard.view')).toBe(false)
    expect(canAccessRoute([], '/')).toBe(false)
    expect(canAccessRoute(['dashboard.view'], '/admin/users')).toBe(false)
    expect(canAccessRoute(['admin.users'], '/admin/users')).toBe(true)
  })
})

describe('member and public routes', () => {
  const operator = SYSTEM_ROLES.platform_operator.permissions

  it('workspace access opens for every tenant role and refuses platform operators', () => {
    for (const s of TENANT_ROLE_SLUGS) {
      expect(canAccessRoute(SYSTEM_ROLES[s].permissions, '/settings/workspace-access'), s).toBe(true)
    }
    expect(canAccessRoute(['mytasks.view'], '/settings/workspace-access')).toBe(true)
    expect(canAccessRoute(operator, '/settings/workspace-access')).toBe(false)
    expect(canAccessRoute([], '/settings/workspace-access')).toBe(false)
    expect(isTenantMember(operator)).toBe(false)
  })

  it('Future Reporting (a sample-data preview) opens for every tenant role and refuses platform operators', () => {
    for (const s of TENANT_ROLE_SLUGS) expect(canAccessRoute(SYSTEM_ROLES[s].permissions, '/future'), s).toBe(true)
    expect(canAccessRoute(['dashboard.view'], '/future')).toBe(true)
    expect(canAccessRoute(operator, '/future')).toBe(false)
    expect(canAccessRoute([], '/future')).toBe(false)
  })

  it('admin pages are guarded by the permission their API requires', () => {
    const can = (slug: keyof typeof SYSTEM_ROLES, route: string) =>
      canAccessRoute(SYSTEM_ROLES[slug].permissions, route)
    // api/admin/scim-tokens.ts and api/admin/api-keys.ts: admin.users.
    for (const r of ['/admin/scim', '/admin/api-keys']) {
      expect(ROUTE_PERMISSIONS[r]).toBe('admin.users')
      expect(can('platform_admin', r)).toBe(true)
      expect(can('group_sustainability_officer', r)).toBe(false)
      expect(can('auditor', r)).toBe(false)
    }
    expect(ROUTE_PERMISSIONS['/admin/system-status']).toBe('admin.settings')
    expect(can('data_contributor', '/admin/system-status')).toBe(false)
    // The audit chain is read by the people who read the audit log; a viewer is not one of them.
    expect(ROUTE_PERMISSIONS['/admin/audit-chain']).toBe(ROUTE_PERMISSIONS['/admin/audit'])
    expect(can('auditor', '/admin/audit-chain')).toBe(true)
    expect(can('viewer', '/admin/audit-chain')).toBe(false)
    expect(can('viewer', '/admin/audit')).toBe(false)
    // Read views: targets for analysts, the data standard for data holders.
    expect(can('auditor', '/admin/targets')).toBe(true)
    expect(can('data_contributor', '/admin/targets')).toBe(false)
    expect(can('data_contributor', '/admin/data-standard')).toBe(true)
    expect(can('board_signatory', '/admin/data-standard')).toBe(false)
  })

  it('the review queue segments open for those who decide in them', () => {
    const can = (slug: keyof typeof SYSTEM_ROLES, route: string) =>
      canAccessRoute(SYSTEM_ROLES[slug].permissions, route)
    expect(can('subsidiary_lead', '/workflow/review')).toBe(true)
    expect(can('subsidiary_lead', '/workflow/approval')).toBe(false)
    expect(can('section_author', '/workflow/sections')).toBe(true)
    expect(can('data_contributor', '/workflow/sections')).toBe(false)
    expect(can('board_signatory', '/workflow/signatures')).toBe(true)
    expect(can('auditor', '/workflow/signatures')).toBe(false)
    // The progress page keeps its own, wider rule.
    expect(can('data_contributor', '/workflow')).toBe(true)
  })

  it('the longer member rule does not loosen the rest of /settings', () => {
    expect(canAccessRoute(SYSTEM_ROLES.data_contributor.permissions, '/settings')).toBe(false)
    expect(canAccessRoute(SYSTEM_ROLES.data_contributor.permissions, '/settings/integrations')).toBe(false)
    expect(canAccessRoute(SYSTEM_ROLES.platform_admin.permissions, '/settings/integrations')).toBe(true)
  })

  it('sign-up pages open without a session', () => {
    for (const r of ['/signup', '/signup/verify']) {
      expect(isPublicAppRoute(r)).toBe(true)
      expect(canAccessRoute([], r)).toBe(true)
      expect(canAccessRoute(null, r)).toBe(true)
    }
    expect(isPublicAppRoute('/signups')).toBe(false)
    expect(isPublicAppRoute('/dashboard')).toBe(false)
  })
})

describe('canGrantRole', () => {
  const admin = { granterPermissions: SYSTEM_ROLES.platform_admin.permissions, granterRoleSlugs: ['platform_admin'] }
  const hr = { granterPermissions: ['admin.users', 'dashboard.view'], granterRoleSlugs: ['people_admin'] }

  it('admin may grant any tenant system role to someone else', () => {
    for (const s of TENANT_ROLE_SLUGS) {
      expect(
        canGrantRole({ ...admin, roleSlug: s, rolePermissions: SYSTEM_ROLES[s].permissions, self: false }).ok,
        s,
      ).toBe(true)
    }
  })

  it('nobody changes their own roles', () => {
    expect(canGrantRole({ ...admin, roleSlug: 'viewer', rolePermissions: [], self: true })).toEqual({
      ok: false,
      code: 'self_grant',
    })
  })

  it('platform roles and permissions are never grantable by a tenant', () => {
    expect(canGrantRole({ ...admin, roleSlug: 'platform_operator', rolePermissions: [], self: false }).ok).toBe(false)
    expect(
      canGrantRole({ ...admin, roleSlug: 'custom', rolePermissions: ['platform.emission_factors'], self: false }).ok,
    ).toBe(false)
  })

  it('cannot grant above own rank', () => {
    const d = canGrantRole({
      ...hr,
      roleSlug: 'platform_admin',
      rolePermissions: SYSTEM_ROLES.platform_admin.permissions,
      self: false,
    })
    expect(d).toMatchObject({ ok: false, code: 'rank_exceeded' })
  })

  it('cannot hand out permissions one does not hold', () => {
    const d = canGrantRole({
      granterPermissions: ['admin.users', 'dashboard.view'],
      granterRoleSlugs: ['group_sustainability_officer'],
      roleSlug: 'custom',
      rolePermissions: ['admin.roles'],
      self: false,
    })
    expect(d).toMatchObject({ ok: false, code: 'permission_escalation', detail: 'admin.roles' })
  })

  it('requires admin.users', () => {
    expect(
      canGrantRole({
        granterPermissions: ['dashboard.view'],
        granterRoleSlugs: ['platform_admin'],
        roleSlug: 'viewer',
        rolePermissions: [],
        self: false,
      }),
    ).toMatchObject({ ok: false, code: 'missing_admin_users' })
  })
})
