/**
 * Nexus role catalogue — server-defined system roles.
 *
 * Every tenant gets one `roles` row per tenant-scoped role below (is_system =
 * true), kept in sync by the reference seed and by `ensureSystemRoles()` when
 * an org is created. Role → permission links for system roles always come from
 * this file; tenants may add custom roles on top but cannot edit system ones.
 *
 * `rank` orders authority for grants: a user may only grant a role whose rank
 * is ≤ their own highest rank, and only if the role's permissions are a subset
 * of their own (see `canGrantRole` in ./index.ts).
 */
import { TENANT_PERMISSIONS, PLATFORM_PERMISSIONS, type Permission } from './permissions.js'

export type RoleScope = 'tenant' | 'platform'
export type RoleTier = 'group' | 'subsidiary' | 'plant' | 'cross' | 'platform'

export type SystemRoleSlug =
  | 'platform_operator'
  | 'platform_admin'
  | 'group_sustainability_officer'
  | 'report_owner'
  | 'board_signatory'
  | 'subsidiary_lead'
  | 'plant_manager'
  | 'section_author'
  | 'narrative_owner'
  | 'data_contributor'
  | 'auditor'
  | 'viewer'

export interface SystemRole {
  slug: SystemRoleSlug
  name: string
  nameZh: string
  description: string
  scope: RoleScope
  tier: RoleTier
  rank: number
  /** Entity scope for queues: 'org' sees the whole tenant; 'entity' sees its org_members subtree. */
  dataScope: 'org' | 'entity'
  /**
   * Where sign-in lands. Every tenant role lands on `/`, which renders the
   * persona home for the session (src/features/home, GET /api/dashboard/home);
   * the operator lands on the platform console.
   */
  homeRoute: string
  permissions: readonly Permission[]
}

const BASE: Permission[] = ['dashboard.view', 'mytasks.view', 'calculators.view', 'reports.view']

const ALL_TENANT = TENANT_PERMISSIONS

export const SYSTEM_ROLES: Record<SystemRoleSlug, SystemRole> = {
  platform_operator: {
    slug: 'platform_operator',
    name: 'Platform Operator',
    nameZh: '平台运营',
    description:
      'Nexus staff. Lives outside tenants (the platform organisation): provisions and suspends tenants, edits the global factor library. Never reads tenant data without a tenant-approved support grant. Granted only via the platform_operators table.',
    scope: 'platform',
    tier: 'platform',
    rank: 100,
    dataScope: 'org',
    homeRoute: '/console',
    permissions: [...PLATFORM_PERMISSIONS],
  },
  platform_admin: {
    slug: 'platform_admin',
    name: 'Platform Admin',
    nameZh: '组织管理员',
    description: 'Tenant administrator. Full access inside the organisation: users, roles, org tree, assignments.',
    scope: 'tenant',
    tier: 'group',
    rank: 90,
    dataScope: 'org',
    homeRoute: '/',
    permissions: [...ALL_TENANT],
  },
  group_sustainability_officer: {
    slug: 'group_sustainability_officer',
    name: 'Group Sustainability Officer',
    nameZh: '集团可持续发展负责人',
    description: 'Approves consolidated figures and publishes the group report.',
    scope: 'tenant',
    tier: 'group',
    rank: 70,
    dataScope: 'org',
    homeRoute: '/',
    permissions: [
      ...BASE,
      'data.view',
      'data.approve',
      'workflow.view',
      'workflow.review',
      'workflow.approve',
      'reports.create',
      'reports.publish',
      'analytics.view',
      'aggregator.view',
      'audit.view',
      'admin.assignments',
    ],
  },
  report_owner: {
    slug: 'report_owner',
    name: 'Report Owner',
    nameZh: '报告主编',
    description:
      'Runs the reporting cycle: assigns work, reviews, builds and publishes the report. Does not approve data.',
    scope: 'tenant',
    tier: 'group',
    rank: 70,
    dataScope: 'org',
    homeRoute: '/',
    permissions: [
      ...BASE,
      'data.view',
      'workflow.view',
      'workflow.review',
      'reports.create',
      'reports.author',
      'reports.publish',
      'analytics.view',
      'aggregator.view',
      'audit.view',
      'admin.assignments',
    ],
  },
  board_signatory: {
    slug: 'board_signatory',
    name: 'Board Signatory',
    nameZh: '董事会签署人',
    description: 'Signs off the frozen report candidate. Read-only otherwise.',
    scope: 'tenant',
    tier: 'group',
    rank: 60,
    dataScope: 'org',
    homeRoute: '/',
    // workflow.view: analytics, the roll-up and the report pipeline are computed
    // from the assignment list, which needs it (read-only; deciding needs
    // workflow.review / workflow.approve).
    permissions: [
      'dashboard.view',
      'workflow.view',
      'reports.view',
      'reports.signoff',
      'analytics.view',
      'aggregator.view',
      'audit.view',
    ],
  },
  subsidiary_lead: {
    slug: 'subsidiary_lead',
    name: 'Subsidiary Lead',
    nameZh: '二级单位负责人',
    description: 'Reviews submissions in their subsidiary and rolls up the subsidiary total.',
    scope: 'tenant',
    tier: 'subsidiary',
    rank: 50,
    dataScope: 'entity',
    homeRoute: '/',
    permissions: [
      ...BASE,
      'data.view',
      'workflow.view',
      'workflow.review',
      'analytics.view',
      'aggregator.view',
      'admin.assignments',
    ],
  },
  plant_manager: {
    slug: 'plant_manager',
    name: 'Plant Manager',
    nameZh: '基地负责人',
    description: 'Owns data entry for a site and assigns contributors.',
    scope: 'tenant',
    tier: 'plant',
    rank: 40,
    dataScope: 'entity',
    homeRoute: '/',
    permissions: [
      ...BASE,
      'calculators.edit',
      'data.view',
      'data.enter',
      'data.upload',
      'workflow.view',
      'workflow.review',
      'analytics.view',
      'admin.assignments',
    ],
  },
  section_author: {
    slug: 'section_author',
    name: 'Section Author',
    nameZh: '章节撰稿人',
    description: 'Writes assigned narrative sections of the report.',
    scope: 'tenant',
    tier: 'cross',
    rank: 30,
    dataScope: 'entity',
    homeRoute: '/',
    permissions: [...BASE, 'data.view', 'data.enter', 'workflow.view', 'reports.author'],
  },
  narrative_owner: {
    slug: 'narrative_owner',
    name: 'Narrative Owner',
    nameZh: '叙述性披露负责人',
    description: 'Writes governance, strategy and management-approach disclosures.',
    scope: 'tenant',
    tier: 'cross',
    rank: 30,
    dataScope: 'entity',
    homeRoute: '/',
    permissions: [...BASE, 'data.view', 'data.enter', 'workflow.view', 'reports.author'],
  },
  data_contributor: {
    slug: 'data_contributor',
    name: 'Data Contributor',
    nameZh: '数据填报人',
    description: 'Answers assigned questionnaires and attaches evidence.',
    scope: 'tenant',
    tier: 'plant',
    rank: 20,
    dataScope: 'entity',
    homeRoute: '/',
    permissions: [...BASE, 'calculators.edit', 'data.view', 'data.enter', 'data.upload', 'workflow.view'],
  },
  auditor: {
    slug: 'auditor',
    name: 'Auditor',
    nameZh: '审计师',
    description: 'Read-only access to data, reports and the audit trail.',
    scope: 'tenant',
    tier: 'cross',
    rank: 10,
    dataScope: 'org',
    homeRoute: '/',
    permissions: [
      'dashboard.view',
      'calculators.view',
      'data.view',
      'workflow.view',
      'reports.view',
      'analytics.view',
      'aggregator.view',
      'audit.view',
    ],
  },
  viewer: {
    slug: 'viewer',
    name: 'Viewer',
    nameZh: '只读用户',
    description: 'Read-only access to dashboards, data and reports.',
    scope: 'tenant',
    tier: 'cross',
    rank: 10,
    dataScope: 'org',
    homeRoute: '/',
    permissions: [
      'dashboard.view',
      'mytasks.view',
      'calculators.view',
      'data.view',
      'workflow.view',
      'reports.view',
      'analytics.view',
    ],
  },
}

export const SYSTEM_ROLE_SLUGS = Object.keys(SYSTEM_ROLES) as SystemRoleSlug[]

/** Roles every tenant receives (platform_operator is excluded — it lives outside tenants). */
export const TENANT_ROLE_SLUGS = SYSTEM_ROLE_SLUGS.filter((s) => SYSTEM_ROLES[s].scope === 'tenant')

/**
 * Legacy role slugs (api/setup.ts five-role model, register.ts) → canonical.
 * The access migration (db/migrations/0002) rewrites stored rows with this
 * same map; the client no longer needs one.
 */
export const LEGACY_ROLE_SLUGS: Record<string, SystemRoleSlug> = {
  admin: 'platform_admin',
  'team-lead': 'subsidiary_lead',
  analyst: 'plant_manager',
}
