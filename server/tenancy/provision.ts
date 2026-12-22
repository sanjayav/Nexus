/**
 * Creating a tenant organisation — the ONE definition, used by operator
 * provisioning (api/platform/tenants.ts) and self-serve sign-up
 * (api/auth/signup.ts). Returns pre-built queries so each caller adds its own
 * rows (first-admin invitation, or the signing-up user) and audit entries and
 * runs everything in one transaction.
 *
 * Creates: the organisation, its market settings (a `cn` tenant starts with AI
 * off — generative-AI filing, README §9), the system roles and their
 * permissions, the 集团 root entity and the setup-checklist state.
 */
import * as crypto from 'crypto'
import type { Sql } from '../platform/db.js'
import { systemRoleQueries } from '../access/roles.js'
import { orgSlug } from '../../shared/org/identifiers.js'
import type { Region } from '../../shared/regions.js'
import type { Plan } from '../../shared/subscription.js'

export interface NewTenant {
  orgId: string
  rootEntityId: string
  name: string
  nameZh?: string | null
  legalName?: string | null
  legalNameZh?: string | null
  uscc?: string | null
  market: 'cn' | 'global'
  region: Region
  plan: Plan
  seatLimit: number | null
  /** null = every catalogue framework. */
  frameworks: string[] | null
  /** Operator user id, or null for a self-serve sign-up. */
  provisionedBy: string | null
  /** Who last touched org_settings (operator email, or the signing-up email). */
  settingsUpdatedBy: string
  signupSource: 'operator' | 'self_serve'
  /** Starts a dated trial of this many days (trial_started_at = now()). */
  trialDays?: number | null
}

/** URL slug: the name, plus a random suffix so two "Acme Ltd" never collide. */
export function newTenantSlug(name: string): string {
  return `${orgSlug(name)}-${crypto.randomBytes(3).toString('hex')}`
}

/** Name of the 集团 root entity: the legal name in the market's language. */
export function rootEntityName(t: Pick<NewTenant, 'market' | 'name' | 'nameZh' | 'legalName' | 'legalNameZh'>): string {
  return t.market === 'cn' ? t.legalNameZh || t.nameZh || t.legalName || t.name : t.legalName || t.name
}

export function tenantCreationQueries(sql: Sql, t: NewTenant) {
  const trialDays = t.plan === 'trial' && t.trialDays ? t.trialDays : null
  return [
    sql`
      INSERT INTO organisations (id, name, name_zh, legal_name, legal_name_zh, slug, region, kind, status, plan, seat_limit,
                                 licensed_frameworks, uscc, country, provisioned_by, provisioned_at,
                                 signup_source, trial_started_at, trial_ends_at)
      VALUES (${t.orgId}, ${t.name}, ${t.nameZh || null}, ${t.legalName || null}, ${t.legalNameZh || null}, ${newTenantSlug(t.name)}, ${t.region},
              'tenant', 'active', ${t.plan}, ${t.seatLimit}, ${t.frameworks}::text[], ${t.uscc || null},
              ${t.market === 'cn' ? 'CN' : null}, ${t.provisionedBy}, now(),
              ${t.signupSource},
              CASE WHEN ${trialDays}::int IS NULL THEN NULL ELSE now() END,
              CASE WHEN ${trialDays}::int IS NULL THEN NULL ELSE now() + make_interval(days => ${trialDays}::int) END)
    `,
    sql`INSERT INTO org_settings (org_id, market, data_residency_region, ai_enabled, updated_by)
        VALUES (${t.orgId}, ${t.market}, ${t.region}, ${t.market !== 'cn'}, ${t.settingsUpdatedBy})`,
    ...systemRoleQueries(sql, t.orgId),
    sql`INSERT INTO org_entities (id, org_id, parent_id, type, name) VALUES (${t.rootEntityId}, ${t.orgId}, NULL, 'group', ${rootEntityName(t)})`,
    sql`INSERT INTO org_setup_state (org_id) VALUES (${t.orgId})`,
  ]
}
