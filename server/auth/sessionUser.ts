/**
 * The session payload — the ONLY place the SPA learns who the user is and what
 * they may do. Returned by /api/auth/login, /api/auth/mfa/verify,
 * /api/auth/register, /api/auth/signup?action=verify and /api/auth/me. Permission names are shared/access keys;
 * the client must not derive permissions from role slugs.
 */
import type { Sql } from '../platform/db.js'
import { isPlatformOperator } from './principal.js'
import { PLATFORM_PERMISSIONS, primaryRole } from '../../shared/access/index.js'
import { loadEntityScope } from '../access/scope.js'
import { loadSubscription } from '../tenancy/subscription.js'
import { subscriptionOf, type Subscription } from '../../shared/subscription.js'

export interface SessionUser {
  id: string
  orgId: string
  email: string
  name: string
  avatarUrl: string | null
  isActive: boolean
  preferredFrameworkId: string
  locale: string | null
  /** Role slugs held in the tenant (shared/access SystemRoleSlug or a custom role slug). */
  roles: string[]
  roleNames: string[]
  /** Most senior system role (drives label + home route); null if only custom roles. */
  primaryRole: string | null
  homeRoute: string
  /** Effective permission keys (shared/access). Empty array = no access. */
  permissions: string[]
  isPlatformOperator: boolean
  /** Where the user may act: whole tenant, or the listed entities and their descendants (server/access/scope.ts). */
  scope: { orgWide: boolean; entities: Array<{ id: string; name: string; type: string }> }
  /**
   * The organisation's plan state (shared/subscription.ts). `trial_expired`
   * means read-only: mutations answer 402 `trial_expired` (server/auth/principal.ts).
   */
  subscription: Subscription
  /**
   * The organisation is the shared, read-only public demo (organisations.is_public_demo):
   * every write answers 403 `demo_read_only`. The SPA shows the demo banner.
   */
  publicDemo: boolean
  createdAt?: string | null
  lastLogin?: string | null
}

export async function loadSessionUser(sql: Sql, userId: string): Promise<SessionUser | null> {
  const rows = (await sql`
    SELECT u.id, u.org_id, u.email, u.name, u.avatar_url, u.is_active, u.created_at, u.last_login,
           u.preferred_framework_id, to_jsonb(u)->>'locale' AS locale,
           (SELECT COALESCE((to_jsonb(o)->>'is_public_demo')::boolean, false)
              FROM organisations o WHERE o.id = u.org_id) AS public_demo,
           array_agg(DISTINCT r.slug) AS role_slugs,
           array_agg(DISTINCT r.name) AS role_names,
           array_agg(DISTINCT p.resource || '.' || p.action) AS permissions
    FROM users u
    LEFT JOIN user_roles ur ON ur.user_id = u.id
    LEFT JOIN roles r ON r.id = ur.role_id AND r.org_id = u.org_id
    LEFT JOIN role_permissions rp ON rp.role_id = r.id
    LEFT JOIN permissions p ON p.id = rp.permission_id
    WHERE u.id = ${userId}
    GROUP BY u.id
  `) as Array<{
    id: string
    org_id: string
    email: string
    name: string
    avatar_url: string | null
    is_active: boolean | null
    created_at: string | null
    last_login: string | null
    preferred_framework_id: string | null
    locale: string | null
    public_demo: boolean | null
    role_slugs: (string | null)[] | null
    role_names: (string | null)[] | null
    permissions: (string | null)[] | null
  }>
  const u = rows.at(0)
  if (!u) return null
  const roles = (u.role_slugs ?? []).filter((x): x is string => Boolean(x))
  const permissions = new Set((u.permissions ?? []).filter((x): x is string => Boolean(x)))
  const operator = await isPlatformOperator(u.id)
  if (operator) for (const p of PLATFORM_PERMISSIONS) permissions.add(p)
  const primary = primaryRole(operator ? [...roles, 'platform_operator'] : roles)
  const scope = await loadEntityScope(sql, u.id, u.org_id, operator ? [...roles, 'platform_operator'] : roles)
  const sub = await loadSubscription(sql, u.org_id)
  return {
    id: u.id,
    orgId: u.org_id,
    email: u.email,
    name: u.name,
    avatarUrl: u.avatar_url,
    isActive: u.is_active !== false,
    preferredFrameworkId: u.preferred_framework_id ?? 'gri',
    locale: u.locale,
    roles,
    roleNames: (u.role_names ?? []).filter((x): x is string => Boolean(x)),
    primaryRole: primary?.slug ?? null,
    homeRoute: primary?.homeRoute ?? '/',
    permissions: [...permissions].sort(),
    isPlatformOperator: operator,
    scope: { orgWide: scope.orgWide, entities: scope.anchors },
    subscription: sub
      ? {
          plan: sub.plan,
          state: sub.state,
          trialEndsAt: sub.trialEndsAt,
          daysLeft: sub.daysLeft,
          upgradeRequested: sub.upgradeRequested,
        }
      : subscriptionOf({ plan: 'standard', trialEndsAt: null }),
    publicDemo: u.public_demo === true,
    createdAt: u.created_at,
    lastLogin: u.last_login,
  }
}
