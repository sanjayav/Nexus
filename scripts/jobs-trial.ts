/**
 * Run the daily trial job locally (same code as the Vercel cron /api/cron/trial):
 * trial reminders (14 / 7 / 1 days, expired) and sign-up housekeeping.
 *
 *   npm run jobs:trial                        now
 *   npm run jobs:trial -- --at 2027-03-01     as if it were that day (UTC midnight)
 *
 * Idempotent per organisation and notice. Refuses remote databases unless
 * NEXUS_ALLOW_REMOTE_DB=1 (scripts/_env.ts).
 */
import { loadLocalEnv, dbHost } from './_env.js'
import { createSql } from '../server/platform/db.js'
import { runTrialNotices } from '../server/tenancy/trialNotices.js'

loadLocalEnv('jobs-trial.ts')

const url = process.env.DATABASE_URL
if (!url) {
  console.error('✗ DATABASE_URL not set (see .env.local.example).')
  process.exit(1)
}
const argAt = process.argv.indexOf('--at')
const at = argAt > 0 ? process.argv[argAt + 1] : undefined
if (at !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(at)) {
  console.error('✗ --at must be YYYY-MM-DD')
  process.exit(1)
}

const sql = createSql(url)
console.log(`▶ jobs:trial → ${dbHost(url)}${at ? ` · as of ${at}` : ''}`)
runTrialNotices(sql, { now: at ? new Date(`${at}T00:00:00Z`) : undefined, log: (m) => console.log('  ' + m) })
  .then(async (stats) => {
    console.log(JSON.stringify(stats, null, 2))
    await (sql as unknown as { end?: () => Promise<void> }).end?.()
    process.exit(0)
  })
  .catch((e) => {
    console.error('✗ trial job failed:', e)
    process.exit(1)
  })
