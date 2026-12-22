/**
 * Demo seed — two self-serve trial organisations, so the trial banner, the
 * read-only state and the console's trial columns can be seen locally.
 * NEVER production (db/seeds/demo/index.ts refuses NODE_ENV=production).
 *
 *   trial@brightwater.example   Brightwater Foods      trial, 12 days left (banner)
 *   expired@kestrel.example     Kestrel Logistics      trial ended 3 days ago (read-only)
 *
 * Both admins are platform_admin; the password is DEMO_PASSWORD (default
 * "demo2026"). The trial dates are re-anchored to "now" on every run, so the
 * days left stay the same however old the local database is.
 */
import * as bcrypt from 'bcryptjs'
import type { Sql } from '../../../server/platform/db.js'
import { ensureSystemRoles, setUserRole } from '../../../server/access/roles.js'
import { TRIAL_DAYS, TRIAL_SEAT_LIMIT } from '../../../shared/subscription.js'

export const TRIAL_DEMO_ORGS = [
  {
    orgId: '00000000-0000-0000-0000-0000000d0001',
    rootId: '00000000-0000-0000-0000-0000000d0002',
    userId: '00000000-0000-0000-0000-0000000d0100',
    name: 'Brightwater Foods',
    slug: 'brightwater-foods-demo',
    email: 'trial@brightwater.example',
    admin: 'Olivia Hart',
    daysLeft: 12,
  },
  {
    orgId: '00000000-0000-0000-0000-0000000e0001',
    rootId: '00000000-0000-0000-0000-0000000e0002',
    userId: '00000000-0000-0000-0000-0000000e0100',
    name: 'Kestrel Logistics',
    slug: 'kestrel-logistics-demo',
    email: 'expired@kestrel.example',
    admin: 'Sam Okafor',
    daysLeft: -3,
  },
] as const

export async function seedTrialOrgs(sql: Sql): Promise<void> {
  const hash = bcrypt.hashSync(process.env.DEMO_PASSWORD || 'demo2026', 10)
  for (const o of TRIAL_DEMO_ORGS) {
    const endsIn = `${o.daysLeft} days`
    const startedAgo = `${TRIAL_DAYS - o.daysLeft} days`
    await sql`
      INSERT INTO organisations (id, name, slug, kind, status, plan, seat_limit, country, provisioned_at,
                                 signup_source, trial_started_at, trial_ends_at)
      VALUES (${o.orgId}, ${o.name}, ${o.slug}, 'tenant', 'active', 'trial', ${TRIAL_SEAT_LIMIT}, 'GB', now() - ${startedAgo}::interval,
              'self_serve', now() - ${startedAgo}::interval, now() + ${endsIn}::interval)
      ON CONFLICT (id) DO UPDATE SET plan = 'trial', status = 'active', signup_source = 'self_serve',
        trial_started_at = EXCLUDED.trial_started_at, trial_ends_at = EXCLUDED.trial_ends_at
    `
    await sql`
      INSERT INTO org_settings (org_id, market, data_residency_region, ai_enabled, updated_by)
      VALUES (${o.orgId}, 'global', 'us', true, 'db/seeds/demo')
      ON CONFLICT (org_id) DO NOTHING
    `
    await ensureSystemRoles(sql, o.orgId)
    await sql`
      INSERT INTO org_entities (id, org_id, parent_id, type, name) VALUES (${o.rootId}, ${o.orgId}, NULL, 'group', ${o.name})
      ON CONFLICT (id) DO NOTHING
    `
    await sql`INSERT INTO org_setup_state (org_id) VALUES (${o.orgId}) ON CONFLICT (org_id) DO NOTHING`
    await sql`
      INSERT INTO users (id, org_id, email, name, password_hash, locale)
      VALUES (${o.userId}, ${o.orgId}, ${o.email}, ${o.admin}, ${hash}, 'en')
      ON CONFLICT (id) DO UPDATE SET password_hash = EXCLUDED.password_hash, is_active = true
    `
    await setUserRole(sql, o.userId, o.orgId, 'platform_admin')
    await sql`
      INSERT INTO org_members (org_id, user_id, entity_id, email, name, role)
      VALUES (${o.orgId}, ${o.userId}, ${o.rootId}, ${o.email}, ${o.admin}, 'platform_admin')
      ON CONFLICT (org_id, email, entity_id) DO NOTHING
    `
    // Reminders re-arm with the re-anchored dates.
    await sql`DELETE FROM trial_notices WHERE org_id = ${o.orgId}`
  }
}
