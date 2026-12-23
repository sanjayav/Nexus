/**
 * shared/access — one permission vocabulary and role catalogue for API + SPA.
 *
 * Rules that both sides rely on:
 *   • An empty permission list grants nothing (`hasPermission([], x) === false`).
 *   • The server's session payload (`/api/auth/me`, login) is the only source of
 *     a user's permissions; the client never derives permissions from a role.
 *   • Grants are bounded by the granter: a role can be granted only if its rank
 *     is ≤ the granter's highest rank AND its permissions ⊆ the granter's.
 */
export * from './permissions.js'
export * from './roles.js'

import { PLATFORM_PERMISSIONS, TENANT_PERMISSIONS, isPermission, type Permission } from './permissions.js'
import { LEGACY_ROLE_SLUGS, SYSTEM_ROLES, type SystemRole, type SystemRoleSlug } from './roles.js'

type PermList = ReadonlyArray<string> | ReadonlySet<string>

function asSet(perms: PermList): ReadonlySet<string> {
  return perms instanceof Set ? perms : new Set(perms as ReadonlyArray<string>)
}

/** Deny-by-default check. Empty / missing permission list → false. */
export function hasPermission(perms: PermList | null | undefined, key: string): boolean {
  if (!perms) return false
  return asSet(perms).has(key)
}

export function hasAnyPermission(perms: PermList | null | undefined, keys: readonly string[]): boolean {
  return keys.some((k) => hasPermission(perms, k))
}

export function hasAllPermissions(perms: PermList | null | undefined, keys: readonly string[]): boolean {
  return keys.length > 0 && keys.every((k) => hasPermission(perms, k))
}

/** Map a stored slug (canonical or legacy) to the canonical system slug, or null for custom roles. */
export function canonicalRoleSlug(slug: string | null | undefined): SystemRoleSlug | null {
  if (!slug) return null
  if (slug in SYSTEM_ROLES) return slug as SystemRoleSlug
  return LEGACY_ROLE_SLUGS[slug] ?? null
}

export function systemRole(slug: string | null | undefined): SystemRole | null {
  const c = canonicalRoleSlug(slug)
  return c ? SYSTEM_ROLES[c] : null
}

/** Highest rank among the given role slugs (custom roles rank 0). */
export function highestRank(slugs: Iterable<string>): number {
  let best = 0
  for (const s of slugs) best = Math.max(best, systemRole(s)?.rank ?? 0)
  return best
}

/**
 * The most senior system role among `slugs` — used for the home route, the
 * role label and queue scope. Returns null when the user holds only custom roles.
 */
export function primaryRole(slugs: Iterable<string>): SystemRole | null {
  let best: SystemRole | null = null
  for (const s of slugs) {
    const r = systemRole(s)
    if (r && (!best || r.rank > best.rank)) best = r
  }
  return best
}

/** True when the holder sees the whole tenant (not only an org_members subtree). */
export function hasOrgWideScope(slugs: Iterable<string>): boolean {
  for (const s of slugs) if (systemRole(s)?.dataScope === 'org') return true
  return false
}

export interface GrantCheckInput {
  /** Granter's effective permissions. */
  granterPermissions: PermList
  /** Granter's role slugs (for rank). */
  granterRoleSlugs: Iterable<string>
  /** Slug of the role being granted. */
  roleSlug: string
  /** Permissions attached to that role (DB truth for custom roles). */
  rolePermissions: Iterable<string>
  /** Is the grant targeting the granter themself? */
  self: boolean
}

export type GrantDecision =
  | { ok: true }
  | {
      ok: false
      code: 'self_grant' | 'missing_admin_users' | 'platform_role' | 'rank_exceeded' | 'permission_escalation'
      detail?: string
    }

/** Pure grant rule shared by /api/users (role assignment) and /api/roles (role edits). */
export function canGrantRole(input: GrantCheckInput): GrantDecision {
  const granter = asSet(input.granterPermissions)
  if (input.self) return { ok: false, code: 'self_grant' }
  if (!granter.has('admin.users')) return { ok: false, code: 'missing_admin_users' }
  const sys = systemRole(input.roleSlug)
  if (sys?.scope === 'platform') return { ok: false, code: 'platform_role' }
  if (sys && sys.rank > highestRank(input.granterRoleSlugs)) {
    return { ok: false, code: 'rank_exceeded', detail: sys.slug }
  }
  for (const perm of input.rolePermissions) {
    if (PLATFORM_PERMISSIONS.includes(perm as Permission)) return { ok: false, code: 'platform_role', detail: perm }
    if (!granter.has(perm)) return { ok: false, code: 'permission_escalation', detail: perm }
  }
  return { ok: true }
}

/** Filter an arbitrary list down to tenant-grantable, known permission keys. */
export function tenantGrantable(perms: Iterable<string>): Permission[] {
  const out: Permission[] = []
  for (const p of perms) if (isPermission(p) && TENANT_PERMISSIONS.includes(p)) out.push(p)
  return out
}

/** Route → permission table for the SPA route guard (longest prefix wins). */
export const ROUTE_PERMISSIONS: Record<string, Permission> = {
  '/dashboard': 'dashboard.view',
  '/my-tasks': 'mytasks.view',
  '/calculators': 'calculators.view',
  '/data': 'data.view',
  '/data/entry': 'data.enter',
  '/workflow': 'workflow.view',
  '/workflow/review': 'workflow.review',
  '/workflow/approval': 'workflow.approve',
  // A segment of the one review queue that is not an assignment decision (sections: ROUTE_ANY_OF below).
  '/workflow/signatures': 'reports.signoff',
  '/work/review': 'workflow.review',
  '/work/approval': 'workflow.approve',
  '/reports': 'reports.view',
  '/reports/auditor': 'audit.view',
  '/analytics': 'analytics.view',
  '/aggregator': 'aggregator.view',
  '/admin/org': 'admin.org',
  '/admin/users': 'admin.users',
  '/admin/assignments': 'admin.assignments',
  '/admin/materiality': 'admin.assignments',
  '/admin/periods': 'admin.assignments',
  '/admin/audit': 'audit.view',
  // Hash chain of approvals: read by the same people who read the audit log.
  '/admin/audit-chain': 'audit.view',
  '/admin/ef-library': 'admin.settings',
  '/admin/gwp': 'admin.settings',
  // The APIs behind these two (api/admin/scim-tokens.ts, api/admin/api-keys.ts) require admin.users.
  '/admin/scim': 'admin.users',
  '/admin/api-keys': 'admin.users',
  '/admin/system-status': 'admin.settings',
  // Read views any analyst or data holder may open; edits are gated by the API (admin.org).
  '/admin/targets': 'analytics.view',
  '/admin/data-standard': 'data.view',
  '/settings': 'admin.settings',
  '/setup': 'admin.org',
  '/console': 'platform.tenants',
}

/**
 * Who has work in the report-sections queue. The queue lists the sections a
 * person owns (writing needs `reports.author`) and the sections waiting for
 * their review, and the server lets a section's reviewer decide with any of
 * these four (server/reports/lifecycle.ts canEditSection / canReviewSection).
 * The page (`/workflow/sections`), its navigation entry and the payload
 * behind it (server/dashboard/home.ts `chapters`) all use this one list.
 */
export const SECTION_QUEUE_PERMISSIONS: readonly Permission[] = [
  'reports.author',
  'reports.create',
  'workflow.review',
  'workflow.approve',
]

/** Routes opened by any one of several permissions (longest prefix wins, together with ROUTE_PERMISSIONS). */
export const ROUTE_ANY_OF: Record<string, readonly Permission[]> = {
  '/workflow/sections': SECTION_QUEUE_PERMISSIONS,
}

/**
 * Routes any tenant member may open, whatever their role — the holder needs at
 * least one tenant-scope permission. Platform operators (platform permissions
 * only) are refused: these pages describe the signed-in user's own tenant.
 */
export const MEMBER_ROUTES: readonly string[] = ['/settings/workspace-access', '/future']

/** SPA routes rendered without a session (self-serve sign-up and its e-mail verification). */
export const PUBLIC_APP_ROUTES: readonly string[] = ['/signup', '/signup/verify']

/** How a route is gated: a specific permission, one of several, any tenant membership, or nothing. */
export type RouteRule =
  | { kind: 'permission'; permission: Permission }
  | { kind: 'anyOf'; permissions: readonly Permission[] }
  | { kind: 'member' }
  | { kind: 'public' }

const ROUTE_RULES: ReadonlyArray<readonly [string, RouteRule]> = [
  ...Object.entries(ROUTE_PERMISSIONS).map(([r, permission]) => [r, { kind: 'permission', permission }] as const),
  ...Object.entries(ROUTE_ANY_OF).map(([r, permissions]) => [r, { kind: 'anyOf', permissions }] as const),
  ...MEMBER_ROUTES.map((r) => [r, { kind: 'member' }] as const),
  ...PUBLIC_APP_ROUTES.map((r) => [r, { kind: 'public' }] as const),
].sort((a, b) => b[0].length - a[0].length)

function matches(route: string, prefix: string): boolean {
  return route === prefix || route.startsWith(prefix + '/')
}

/** The rule that governs `route` (longest prefix wins), or null for routes with no entry. */
export function routeRule(route: string): RouteRule | null {
  for (const [prefix, rule] of ROUTE_RULES) if (matches(route, prefix)) return rule
  return null
}

/** True for SPA routes that render without a session. */
export function isPublicAppRoute(route: string): boolean {
  return routeRule(route)?.kind === 'public'
}

/** True when the permission list includes at least one tenant-scope permission. */
export function isTenantMember(perms: PermList | null | undefined): boolean {
  if (!perms) return false
  for (const p of asSet(perms)) if (TENANT_PERMISSIONS.includes(p as Permission)) return true
  return false
}

/**
 * Deny-by-default route check. Public routes always open; every other route
 * needs a non-empty permission list, then the rule's permission (or tenant
 * membership). Routes with no entry need only an authenticated session.
 */
export function canAccessRoute(perms: PermList | null | undefined, route: string): boolean {
  const rule = routeRule(route)
  if (rule?.kind === 'public') return true
  if (!perms || asSet(perms).size === 0) return false
  if (!rule) return true
  if (rule.kind === 'member') return isTenantMember(perms)
  if (rule.kind === 'anyOf') return rule.permissions.some((p) => hasPermission(perms, p))
  return hasPermission(perms, rule.permission)
}
