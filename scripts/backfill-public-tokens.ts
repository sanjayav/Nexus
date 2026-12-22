/**
 * Index the public tokens held in region databases other than the primary —
 * DRY-RUN BY DEFAULT.
 *
 * Migration 0505_token_routing indexes the tokens stored in the database it
 * runs on; on a deployment with more than one region (DATABASE_URL_<REGION>
 * set), the other regions' report verification tokens, share links and
 * assurance upload links are indexed on the primary (control plane) by this
 * script. Until then the API still finds them by scanning the regions and
 * repairs the index on each hit (server/platform/publicTokens.ts), so this is
 * a one-off after deploying 0505, not a prerequisite.
 *
 *   npm run db:backfill-public-tokens              # dry run: counts per region
 *   npm run db:backfill-public-tokens -- --apply   # write the index rows
 *
 * Idempotent. Same database rules as every script (scripts/_env.ts): a
 * non-local DATABASE_URL needs NODE_ENV=production or NEXUS_ALLOW_REMOTE_DB=1.
 */
import { configuredRegions, getDb, primaryRegion } from '../server/platform/db.js'
import { backfillPublicTokenIndex } from '../server/platform/publicTokens.js'
import { loadLocalEnv } from './_env.js'

loadLocalEnv('backfill-public-tokens.ts')
const APPLY = process.argv.includes('--apply')

async function main(): Promise<number> {
  if (!process.env.DATABASE_URL) {
    console.error('✗ DATABASE_URL not set')
    return 2
  }
  const primary = getDb()
  const others = configuredRegions().filter((r) => r !== primaryRegion() && getDb(r) !== primary)
  if (others.length === 0) {
    console.log('Only the primary region is configured: migration 0505 already indexed its tokens. Nothing to do.')
    return 0
  }
  for (const region of others) {
    const r = await backfillPublicTokenIndex(primary, getDb(region), { apply: APPLY })
    const total = r.found.report_verify + r.found.report_share + r.found.assurance_upload
    console.log(
      `${region}: ${total} token(s) — ${r.found.report_verify} verification, ${r.found.report_share} share link(s), ${r.found.assurance_upload} assurance upload link(s)`,
    )
    if (APPLY) console.log(`  ${r.indexed} index row(s) written`)
  }
  if (!APPLY) console.log('\nDry run. Re-run with --apply to write the index rows.')
  return 0
}

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  },
)
