/**
 * Relabel organisations after their data moved to the primary region's
 * database (README §13, Singapore cut-over). Operator tool — never an API.
 *
 *   RELABEL_DATABASE_URL=<target database> PRIMARY_DATA_REGION=apac \
 *     npx tsx scripts/relabel-region.ts --operator you@aeiforo.com --reason "moved to Supabase Singapore" [--from us] [--apply]
 *
 * Dry run by default: prints the organisations that would change. With
 * --apply it updates organisations.region and org_settings.data_residency_region
 * from --from (default 'us'; NULL counts as 'us') to PRIMARY_DATA_REGION in one
 * transaction and writes a platform_audit_log row ('tenant.region_relabelled')
 * per organisation. Run it only after the data copy has been verified
 * (npm run db:verify-cutover). The URL comes from the shell only, never from
 * dotenv files.
 */
import { parseArgs } from 'node:util'
import { parseRegion } from '../shared/regions.js'
import { createSql, primaryRegion } from '../server/platform/db.js'
import { applyRelabel, planRelabel } from '../server/platform/regionRelabel.js'

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      from: { type: 'string', default: 'us' },
      operator: { type: 'string' },
      reason: { type: 'string' },
      apply: { type: 'boolean', default: false },
    },
  })
  const url = process.env.RELABEL_DATABASE_URL
  if (!url) {
    console.error('Set RELABEL_DATABASE_URL to the database whose organisations should be relabelled.')
    return 2
  }
  const from = parseRegion(values.from)
  if (!from) {
    console.error(`--from must be one of the regions in shared/regions.ts (got "${values.from}").`)
    return 2
  }
  const to = primaryRegion()
  if (!values.operator || !values.reason) {
    console.error('--operator <email> and --reason "<why>" are required (they go into the audit log).')
    return 2
  }

  const sql = createSql(url)
  try {
    const plan = await planRelabel(sql, from, to)
    console.log(`Relabel ${from} → ${to}: ${plan.organisations.length} organisation(s)`)
    for (const o of plan.organisations) console.log(`  ${o.id}  ${o.region ?? '(none)'}  ${o.name}`)
    if (!values.apply) {
      console.log('\nDry run. Re-run with --apply to write the change.')
      return 0
    }
    const result = await applyRelabel(sql, plan, { email: values.operator, reason: values.reason })
    console.log(`\nApplied: ${result.updated} organisation(s) now labelled ${to}; audit rows written.`)
    return 0
  } finally {
    await sql.end()
  }
}

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  },
)
