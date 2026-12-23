/**
 * Client RBAC — a thin view over shared/access (the server's catalogue).
 *
 * Rules:
 *   • Permissions come ONLY from the server session payload (`user.permissions`
 *     from /api/auth/login, /api/auth/me). The client never derives permissions
 *     from a role slug.
 *   • Empty permission list = no access (`hasPermission([], x) === false`).
 *   • Role metadata (name, tier, home route) is read from the shared catalogue;
 *     the server also sends `primaryRole` / `homeRoute` in the session payload.
 */
import type { User } from './session/AuthContext'
import {
  SYSTEM_ROLES,
  canonicalRoleSlug,
  primaryRole,
  hasPermission as sharedHasPermission,
  canAccessRoute as sharedCanAccessRoute,
  type SystemRoleSlug,
} from '../../shared/access'

export type Permission = string

/** The seven roles with their own display name and description in the UI (labels only; navigation is permission-driven). */
export type PlatformRole =
  | 'platform_admin'
  | 'group_sustainability_officer'
  | 'subsidiary_lead'
  | 'plant_manager'
  | 'data_contributor'
  | 'narrative_owner'
  | 'auditor'

/** Every system role slug in the server catalogue (incl. report_owner, section_author, board_signatory, viewer, platform_operator). */
export type RoleSlug = SystemRoleSlug

export interface RoleDefinition {
  slug: RoleSlug
  name: string
  nameZh: string
  description: string
  tier: 'group' | 'subsidiary' | 'plant' | 'cross' | 'platform'
  homeRoute: string
  /** Catalogue default for the role — display only (e.g. role pickers). Never used for access decisions. */
  permissions: Permission[]
}

function def(slug: RoleSlug): RoleDefinition {
  const r = SYSTEM_ROLES[slug]
  return {
    slug,
    name: r.name,
    nameZh: r.nameZh,
    description: r.description,
    tier: r.tier,
    homeRoute: r.homeRoute,
    permissions: [...r.permissions],
  }
}

const UI_ROLES: PlatformRole[] = [
  'platform_admin',
  'group_sustainability_officer',
  'subsidiary_lead',
  'plant_manager',
  'data_contributor',
  'narrative_owner',
  'auditor',
]

/** Display metadata for the seven UI roles (from shared/access). */
export const ROLE_CATALOG: Record<PlatformRole, RoleDefinition> = Object.fromEntries(
  UI_ROLES.map((s) => [s, def(s)]),
) as Record<PlatformRole, RoleDefinition>

/**
 * Roles without their own label are named after the nearest of the seven.
 * Used for display and for a few role-flavoured hints; never for what a
 * session may see or open — that is `canAccessRoute` and app/shell/navigation.ts.
 */
const UI_PERSONA: Record<RoleSlug, PlatformRole> = {
  platform_operator: 'platform_admin',
  platform_admin: 'platform_admin',
  group_sustainability_officer: 'group_sustainability_officer',
  report_owner: 'group_sustainability_officer',
  board_signatory: 'auditor',
  subsidiary_lead: 'subsidiary_lead',
  plant_manager: 'plant_manager',
  section_author: 'narrative_owner',
  narrative_owner: 'narrative_owner',
  data_contributor: 'data_contributor',
  auditor: 'auditor',
  viewer: 'auditor',
}

type SessionLike = User & { primaryRole?: string | null; homeRoute?: string }

/** UI persona for labels. Prefers the server's `primaryRole`. */
export function resolveRole(user: User | null | undefined): PlatformRole {
  if (!user) return 'data_contributor'
  const u = user as SessionLike
  const server = canonicalRoleSlug(u.primaryRole ?? null)
  if (server) return UI_PERSONA[server]
  const best = primaryRole((u.roles ?? []).filter(Boolean))
  if (best) return UI_PERSONA[best.slug]
  return 'data_contributor'
}

/** The user's effective permissions — exactly what the server sent; never inferred. */
export function resolvePermissions(user: User | null | undefined): Permission[] {
  if (!user) return []
  return Array.isArray(user.permissions) ? user.permissions : []
}

/** Deny-by-default: an empty permission list grants nothing. */
export function hasPermission(perms: Permission[], key: string): boolean {
  return sharedHasPermission(perms, key)
}

/** Deny-by-default route check (empty permissions → false). */
export function canAccessRoute(perms: Permission[], route: string): boolean {
  return sharedCanAccessRoute(perms, route)
}

export function homeRouteFor(user: User | null | undefined): string {
  if (!user) return '/login'
  const u = user as SessionLike
  if (typeof u.homeRoute === 'string' && u.homeRoute) return u.homeRoute
  return ROLE_CATALOG[resolveRole(user)].homeRoute
}
