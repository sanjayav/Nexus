/**
 * Rename the demo workspaces of an existing database to the Aeiforo names
 * (db/seeds/demo/brand.ts). Operator tool, never an API. README §4 and §13.
 *
 *   npm run db:demo:rebrand                 dry run: prints what would change, writes nothing
 *   npm run db:demo:rebrand -- --apply      one transaction; rolls back if a retired name is left
 *   npm run db:demo:rebrand -- --apply --operator you@aeiforo.com
 *
 * Target: MIGRATE_DATABASE_URL, else DATABASE_URL (a session connection, port
 * 5432), with the same rule as db/migrate.ts: a remote database only with
 * NODE_ENV=production, or NEXUS_ALLOW_REMOTE_DB=1 for a deliberate one-off.
 *
 * It only ever touches the four demo organisations, by fixed id, and each only
 * when it is recognisably the demo (db/seeds/demo/rebrand.ts). Customer and
 * trial workspaces are never read for writing. Safe to run again: the second
 * run reports nothing to change. Exit code 0 = nothing to do or applied,
 * 1 = error, 3 = dry run found changes.
 */
import { parseArgs } from 'node:util'
import { createSql } from '../server/platform/db.js'
import { assertMigrationTarget } from '../db/migrate.js'
import { applyDemoRebrand, describeRebrand, planDemoRebrand } from '../db/seeds/demo/rebrand.js'
import { dbHost, loadLocalEnv } from './_env.js'

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      apply: { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
      operator: { type: 'string' },
      reason: { type: 'string' },
    },
  })
  if (values.apply && values['dry-run']) {
    console.error('✗ Pass --apply or --dry-run, not both.')
    return 1
  }
  loadLocalEnv('rebrand-demo.ts')
  const url = process.env.MIGRATE_DATABASE_URL || process.env.DATABASE_URL
  if (!url) {
    console.error('✗ MIGRATE_DATABASE_URL / DATABASE_URL not set.')
    return 1
  }
  assertMigrationTarget(url)

  const sql = createSql(url)
  try {
    console.log(`▶ db:demo:rebrand → ${dbHost(url)} ${values.apply ? '(apply)' : '(dry run)'}\n`)
    const plan = await planDemoRebrand(sql)
    for (const line of describeRebrand(plan)) console.log(line)
    if (plan.blockers.length > 0) return 1
    if (plan.total === 0) {
      console.log('\n✓ Nothing to change: the demo workspaces already carry the Aeiforo names.')
      return 0
    }
    if (!values.apply) {
      console.log(`\nDry run: ${plan.total} value(s) would change. Re-run with -- --apply to write them.`)
      return 3
    }
    await applyDemoRebrand(sql, plan, {
      email: values.operator ?? 'scripts/rebrand-demo.ts',
      reason: values.reason,
    })
    const after = await planDemoRebrand(sql)
    if (after.total !== 0) {
      console.error(`\n✗ ${after.total} value(s) still differ after applying. Run the dry run again and read it.`)
      return 1
    }
    console.log(`\n✓ Applied: ${plan.total} value(s) changed in one transaction; a second pass finds nothing.`)
    return 0
  } finally {
    await (sql as unknown as { end?: () => Promise<void> }).end?.()
  }
}

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    console.error('✗ ' + (err instanceof Error ? err.message : String(err)))
    process.exit(1)
  },
)
