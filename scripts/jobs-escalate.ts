/**
 * Run the daily reminder / escalation job locally (same code as the Vercel cron).
 *
 *   npm run jobs:escalate                     today (NEXUS_JOBS_TZ, default UTC)
 *   npm run jobs:escalate -- --day 2026-11-12 a specific day
 *   npm run jobs:escalate -- --force          re-run a day that already finished
 *
 * Idempotent per day. Refuses remote databases unless NEXUS_ALLOW_REMOTE_DB=1
 * (scripts/_env.ts).
 */
import { loadLocalEnv, dbHost } from './_env.js'
import { createSql } from '../server/platform/db.js'
import { runEscalation } from '../server/collection/escalation.js'

loadLocalEnv('jobs-escalate.ts')

const url = process.env.DATABASE_URL
if (!url) {
  console.error('✗ DATABASE_URL not set (see .env.local.example).')
  process.exit(1)
}
const argDay = process.argv.indexOf('--day')
const day = argDay > 0 ? process.argv[argDay + 1] : undefined
if (day !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
  console.error('✗ --day must be YYYY-MM-DD')
  process.exit(1)
}

const sql = createSql(url)
console.log(`▶ jobs:escalate → ${dbHost(url)}${day ? ` · day ${day}` : ''}`)
runEscalation(sql, { day, force: process.argv.includes('--force'), log: (m) => console.log('  ' + m) })
  .then(async (stats) => {
    console.log(JSON.stringify(stats, null, 2))
    await (sql as unknown as { end?: () => Promise<void> }).end?.()
    process.exit(0)
  })
  .catch((e) => {
    console.error('✗ escalation failed:', e)
    process.exit(1)
  })
