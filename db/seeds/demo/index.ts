/**
 * Demo seeds — fictional organisations, users with a known password, tasks and
 * values for local development and sales demos. NEVER production: the CLI
 * (db/seed.ts) refuses `--demo` when NODE_ENV=production, and refuses any
 * non-local database unless NEXUS_ALLOW_REMOTE_DB=1 (a deliberate one-off, e.g. a Supabase branch).
 *
 * Requires the migrations and the reference seed.
 */
import type { Sql } from '../../../server/platform/db.js'
import { backfillAssignmentCadence } from '../reference/data-standard.js'
import { seedGlobalDemoOrg } from './global-org.js'
import { seedOrgStructure } from './org-structure.js'
import { seedRealisticValues } from './realistic-values.js'
import { seedClientAssignments } from './client-assignments.js'
import { seedCnDemoOrg } from './cn-org.js'
import { seedCollectionRouting } from './collection-routing.js'
import { seedPlatformOperator, seedDemoOnboardingState } from './platform-operator.js'
import { seedDemoPersonas } from './personas.js'
import { seedDemoReports } from './reports.js'
import { seedTrialOrgs } from './trial-orgs.js'
import { CN_DEMO, GLOBAL_DEMO } from './brand.js'
import { rebrandDemoOrgs } from './rebrand.js'

export function assertDemoAllowed(env: Record<string, string | undefined> = process.env): void {
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed demo accounts with NODE_ENV=production. Demo users have a published password.')
  }
}

export async function seedDemo(sql: Sql, opts: { cn?: boolean; log?: (m: string) => void } = {}): Promise<void> {
  assertDemoAllowed()
  const log = opts.log ?? (() => {})
  const step = async (name: string, fn: () => Promise<unknown>) => {
    const t0 = Date.now()
    await fn()
    log(`  ✓ ${name} (${Date.now() - t0} ms)`)
  }
  // A database seeded under the retired demo names is renamed first, so the steps below find
  // their rows by id and update them instead of leaving two sets of names. No-op on a new database.
  await step('demo names (retired names → Aeiforo)', () => rebrandDemoOrgs(sql, { apply: true }))
  await step(`${GLOBAL_DEMO.name} + 6 demo users`, () => seedGlobalDemoOrg(sql))
  await step('org structure, members, starter assignments', () => seedOrgStructure(sql))
  await step('realistic values', () => seedRealisticValues(sql))
  await step('client demo assignments', () => seedClientAssignments(sql))
  if (opts.cn !== false) await step(`Chinese demo org ${CN_DEMO.name}`, () => seedCnDemoOrg(sql))
  await step('persona demo users + mobile numbers', () => seedDemoPersonas(sql, { cn: opts.cn }))
  await step('assignment cadence', () => backfillAssignmentCadence(sql))
  await step('collection routing, FY2026 period, approval records', () => seedCollectionRouting(sql))
  await step('platform operator ops@aeiforo.com', () => seedPlatformOperator(sql))
  await step('demo tenants onboarding state', () => seedDemoOnboardingState(sql))
  await step('demo reports (lifecycle drafts)', () => seedDemoReports(sql, { cn: opts.cn }))
  await step('self-serve trial orgs (12 days left, expired)', () => seedTrialOrgs(sql))
}
