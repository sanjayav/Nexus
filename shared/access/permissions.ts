/**
 * Nexus permission vocabulary — the ONE list of permission names.
 *
 * Imported by the API (`server/auth/principal.ts`, route guards, reference seed) and by the
 * SPA (`src/lib/rbac.ts`). Pure TypeScript: no DOM, Node or framework imports.
 *
 * Names are `resource.action`. The reference seed (`db/seeds/reference/access.ts`)
 * writes every `tenant` permission into the `permissions` table; `platform`
 * permissions are never stored there, so no tenant role can ever hold them —
 * they are granted only to rows in `platform_operators`.
 */

export type PermissionScope = 'tenant' | 'platform'

export interface PermissionDef {
  key: string
  resource: string
  action: string
  scope: PermissionScope
  description: string
}

function p(key: string, scope: PermissionScope, description: string): PermissionDef {
  const [resource, action] = key.split('.')
  if (!resource || !action) throw new Error(`Permission key '${key}' is not '<resource>.<action>'`)
  return { key, resource, action, scope, description }
}

export const PERMISSION_DEFS = [
  p('dashboard.view', 'tenant', 'View dashboards and the home page'),
  p('mytasks.view', 'tenant', 'View own assigned tasks'),
  p('calculators.view', 'tenant', 'View GHG calculators'),
  p('calculators.edit', 'tenant', 'Run calculations and save results'),
  p('data.view', 'tenant', 'View collected data and data hub modules'),
  p('data.enter', 'tenant', 'Enter values on assigned disclosures'),
  p('data.upload', 'tenant', 'Upload / import activity data and evidence'),
  p('data.approve', 'tenant', 'Approve submitted activity data (data_value workflow)'),
  p('workflow.view', 'tenant', 'View workflow queues'),
  p('workflow.review', 'tenant', 'Review submitted disclosures (first line)'),
  p('workflow.approve', 'tenant', 'Approve reviewed disclosures (second line)'),
  p('reports.view', 'tenant', 'View reports and published artefacts'),
  p('reports.create', 'tenant', 'Create and edit reports'),
  p('reports.author', 'tenant', 'Write narrative report sections'),
  p('reports.signoff', 'tenant', 'Sign off a frozen report candidate (board)'),
  p('reports.publish', 'tenant', 'Publish reports externally'),
  p('analytics.view', 'tenant', 'View analytics and anomaly detection'),
  p('aggregator.view', 'tenant', 'View group roll-up / aggregation'),
  p('audit.view', 'tenant', 'View the audit trail'),
  p('admin.assignments', 'tenant', 'Manage disclosure assignments and reporting periods'),
  p('admin.users', 'tenant', 'Manage users, invitations and memberships'),
  p('admin.roles', 'tenant', 'Manage roles and permissions'),
  p('admin.org', 'tenant', 'Manage organisation structure and settings'),
  p('admin.settings', 'tenant', 'Manage system settings (factor library, integrations)'),
  p('platform.tenants', 'platform', 'Operate tenants (provision, suspend) — platform operators only'),
  p('platform.emission_factors', 'platform', 'Edit the global emission-factor library — platform operators only'),
] as const satisfies readonly PermissionDef[]

export type Permission = (typeof PERMISSION_DEFS)[number]['key']

export const PERMISSIONS: readonly Permission[] = PERMISSION_DEFS.map((d) => d.key)

export const TENANT_PERMISSIONS: readonly Permission[] = PERMISSION_DEFS.filter((d) => d.scope === 'tenant').map(
  (d) => d.key,
)

export const PLATFORM_PERMISSIONS: readonly Permission[] = PERMISSION_DEFS.filter((d) => d.scope === 'platform').map(
  (d) => d.key,
)

const KNOWN = new Set<string>(PERMISSIONS)

export function isPermission(key: string): key is Permission {
  return KNOWN.has(key)
}

/** Named constants so call sites don't scatter string literals. */
export const P = {
  dashboardView: 'dashboard.view',
  myTasksView: 'mytasks.view',
  calculatorsView: 'calculators.view',
  calculatorsEdit: 'calculators.edit',
  dataView: 'data.view',
  dataEnter: 'data.enter',
  dataUpload: 'data.upload',
  dataApprove: 'data.approve',
  workflowView: 'workflow.view',
  workflowReview: 'workflow.review',
  workflowApprove: 'workflow.approve',
  reportsView: 'reports.view',
  reportsCreate: 'reports.create',
  reportsAuthor: 'reports.author',
  reportsSignoff: 'reports.signoff',
  reportsPublish: 'reports.publish',
  analyticsView: 'analytics.view',
  aggregatorView: 'aggregator.view',
  auditView: 'audit.view',
  adminAssignments: 'admin.assignments',
  adminUsers: 'admin.users',
  adminRoles: 'admin.roles',
  adminOrg: 'admin.org',
  adminSettings: 'admin.settings',
  platformTenants: 'platform.tenants',
  platformEmissionFactors: 'platform.emission_factors',
} as const satisfies Record<string, Permission>
