/**
 * Seed runner.
 *
 *   npm run db:seed:reference      reference data (safe for production; CI runs it after db:migrate)
 *   npm run db:seed:demo           demo orgs + users (local only; refused in production)
 *   npm run db:seed:demo -- --no-cn   …without the Chinese demo org
 *
 * Target: MIGRATE_DATABASE_URL, else DATABASE_URL. Same remote-DB rules as
 * db/migrate.ts; `--demo` additionally refuses NODE_ENV=production outright.
 */
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createSql } from '../server/platform/db.js'
import { assertMigrationTarget } from './migrate.js'
import { seedReference } from './seeds/reference/index.js'
import { assertDemoAllowed, seedDemo } from './seeds/demo/index.js'

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const { loadLocalEnv, dbHost } = await import('../scripts/_env.js')
  loadLocalEnv('db/seed.ts')
  const url = process.env.MIGRATE_DATABASE_URL || process.env.DATABASE_URL
  const which = process.argv.includes('--demo') ? 'demo' : process.argv.includes('--reference') ? 'reference' : null
  const fail = (m: string) => {
    console.error('✗ ' + m)
    process.exit(1)
  }
  if (!which) fail('Pass --reference or --demo.')
  if (!url) fail('MIGRATE_DATABASE_URL / DATABASE_URL not set (see .env.local.example).')
  try {
    assertMigrationTarget(url!)
    if (which === 'demo') assertDemoAllowed()
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e))
  }
  const sql = createSql(url!)
  console.log(`▶ db:seed:${which} → ${dbHost(url)}`)
  const run =
    which === 'demo'
      ? seedDemo(sql, { cn: !process.argv.includes('--no-cn'), log: (m) => console.log(m) })
      : seedReference(sql, (m) => console.log(m))
  run
    .then(async () => {
      await (sql as unknown as { end?: () => Promise<void> }).end?.()
      console.log(`✓ ${which} seed complete`)
      process.exit(0)
    })
    .catch((e) => fail(e instanceof Error ? (e.stack ?? e.message) : String(e)))
}
