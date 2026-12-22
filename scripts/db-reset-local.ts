/**
 * Rebuild the LOCAL development database from scratch, reproducibly.
 *
 *   npm run db:reset:local
 *
 * Steps:
 *   1. DROP SCHEMA public CASCADE; CREATE SCHEMA public   (local only!)
 *   2. db/migrate.ts         — every file in db/migrations, in order
 *   3. db:seed:reference     — permissions + system roles, emission factors,
 *                              framework catalogues (GRI, ESRS, ISSB, TCFD, CDP,
 *                              SEC, CA, EU Taxonomy, CN-SSE, CN-CSDS, HKEX, CASS),
 *                              connector templates, concept mappings, data standard
 *   4. db:seed:demo          — Nexus Demo Workspace + users, org tree, assignments,
 *                              values, and the Chinese demo org (skip with --no-cn)
 *   5. one-off backfills     — period → reporting_year links, data_value.org_id
 *
 * Refuses to run unless DATABASE_URL points at localhost / 127.0.0.1 / ::1
 * or a unix socket. NEXUS_ALLOW_REMOTE_DB does NOT override this.
 *
 * Flags:
 *   --no-drop   keep existing data; just apply pending migrations + seeds (idempotent)
 *   --no-cn     skip the Chinese demo org
 *   --rate-limits  only empty rate_limit_buckets (no migrations, no seeds) — for re-running
 *               specs against an already seeded database without the sign-in / OTP /
 *               sign-up limiters left over from the last run refusing them.
 *               (`npm run e2e:stack` runs a full reset first, so it never needs this.)
 *
 * Every mode empties rate_limit_buckets; a full reset does so by dropping the schema.
 */
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { loadLocalEnv, isLocalUrl, dbHost, ROOT } from './_env.js'
import { createSql } from '../server/platform/db.js'
import { migrate } from '../db/migrate.js'
import { seedReference } from '../db/seeds/reference/index.js'
import { seedDemo } from '../db/seeds/demo/index.js'

loadLocalEnv('db-reset-local.ts')

const url = process.env.DATABASE_URL
if (!url) {
  console.error('✗ DATABASE_URL not set. Create .env.development.local (see .env.local.example).')
  process.exit(1)
}
if (!isLocalUrl(url)) {
  console.error(
    `✗ Refusing to reset a non-local database (host=${dbHost(url)}). db:reset:local only touches localhost.`,
  )
  process.exit(1)
}
if (process.env.NODE_ENV === 'production') {
  console.error('✗ Refusing to run with NODE_ENV=production.')
  process.exit(1)
}

const NO_DROP = process.argv.includes('--no-drop')
const NO_CN = process.argv.includes('--no-cn')
const RATE_LIMITS_ONLY = process.argv.includes('--rate-limits')

const BACKFILLS: Array<{ name: string; file: string; args?: string[] }> = [
  { name: 'Link periods → reporting years', file: 'backfill-period-years.ts', args: ['--apply'] },
  { name: 'Stamp data_value.org_id', file: 'backfill-data-value-org.ts', args: ['--apply'] },
]

async function main() {
  const sql = createSql(url!) as unknown as Parameters<typeof seedReference>[0] & { end?: () => Promise<void> }
  if (RATE_LIMITS_ONLY) {
    await sql`TRUNCATE rate_limit_buckets`
    await sql.end?.()
    console.log(`✓ Rate-limit buckets cleared → ${dbHost(url)} ${new URL(url!).pathname}`)
    return
  }

  console.log(`\n▶ Local DB reset → ${dbHost(url)} ${new URL(url!).pathname}\n`)

  if (!NO_DROP) {
    console.log('━━━ Drop + recreate schema public ━━━')
    await sql`DROP SCHEMA IF EXISTS public CASCADE`
    await sql`CREATE SCHEMA public`
    console.log('  ✓ schema public recreated')
  }

  console.log('\n━━━ Migrations (db/migrations) ━━━')
  const r = await migrate(url!, { log: (m) => console.log(m) })
  console.log(`  ${r.applied.length} applied, ${r.skipped.length} already applied`)

  console.log('\n━━━ Reference seed ━━━')
  await seedReference(sql, (m) => console.log(m))

  console.log('\n━━━ Demo seed ━━━')
  await seedDemo(sql, { cn: !NO_CN, log: (m) => console.log(m) })

  for (const step of BACKFILLS) {
    console.log(`\n━━━ ${step.name} (${step.file}) ━━━`)
    const res = spawnSync(
      process.execPath,
      ['--import', 'tsx', join(ROOT, 'scripts', step.file), ...(step.args ?? [])],
      {
        stdio: 'inherit',
        env: process.env,
        cwd: ROOT,
      },
    )
    if (res.status !== 0) {
      console.error(`\n✗ Step "${step.name}" failed with exit code ${res.status}.`)
      process.exit(res.status ?? 1)
    }
  }

  if (NO_DROP) {
    await sql`TRUNCATE rate_limit_buckets`
    console.log('\n  ✓ rate-limit buckets cleared')
  }

  await sql.end?.()
  console.log('\n✓ Local database ready. Start the stack with: npm run dev:all\n')
}

main().catch((e) => {
  console.error('\n✗ db:reset:local failed:', e)
  process.exit(1)
})
