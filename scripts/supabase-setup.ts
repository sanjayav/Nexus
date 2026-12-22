/**
 * Create or update the private Supabase Storage buckets Nexus uses.
 *
 *   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<service key> \
 *     npm run storage:setup            # shows the plan, changes nothing
 *   … npm run storage:setup -- --yes   # applies it
 *
 * Buckets (server/platform/storage.ts BUCKETS): `evidence` and `report-artifacts`, both
 * private, each with its size limit and MIME allow-list. Idempotent: a bucket
 * that already matches is left alone; one that differs is updated; a missing
 * one is created. Never deletes a bucket or an object.
 *
 * Reads SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY from the shell only — no
 * dotenv files — so it can never pick up a key by accident.
 */
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BUCKETS, SupabaseStorage, type BucketSpec } from '../server/platform/storage.js'

type Current = Awaited<ReturnType<SupabaseStorage['getBucket']>>

export type BucketAction = { spec: BucketSpec; action: 'create' | 'update' | 'ok'; differences: string[] }

/** What has to change for one bucket to match its spec. */
export function planBucket(spec: BucketSpec, current: Current): BucketAction {
  if (!current) return { spec, action: 'create', differences: ['missing'] }
  const differences: string[] = []
  if (current.public) differences.push('public → private')
  if (Number(current.file_size_limit ?? 0) !== spec.fileSizeLimit)
    differences.push(`file_size_limit ${current.file_size_limit ?? 'none'} → ${spec.fileSizeLimit}`)
  const have = [...(current.allowed_mime_types ?? [])].sort().join(',')
  const want = [...spec.allowedMimeTypes].sort().join(',')
  if (have !== want) differences.push(`allowed_mime_types [${have || 'any'}] → [${want}]`)
  return { spec, action: differences.length ? 'update' : 'ok', differences }
}

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(0)} MB`

async function main(): Promise<number> {
  const url = process.env.SUPABASE_URL?.trim()
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!url || !key) {
    console.error('✗ Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the shell (Supabase → Project Settings → API).')
    return 1
  }
  const apply = process.argv.includes('--yes')
  const store = new SupabaseStorage({ url, serviceRoleKey: key })
  console.log(`▶ Supabase Storage at ${new URL(url).host}${apply ? '' : ' (plan only — re-run with --yes to apply)'}\n`)

  const plan: BucketAction[] = []
  for (const spec of Object.values(BUCKETS)) plan.push(planBucket(spec, await store.getBucket(spec.id)))

  for (const p of plan) {
    const what = `${p.spec.id.padEnd(17)} private, ≤ ${mb(p.spec.fileSizeLimit)}, ${p.spec.allowedMimeTypes.length} MIME type(s)`
    if (p.action === 'ok') console.log(`  ✓ ${what} — already correct`)
    else
      console.log(
        `  ${p.action === 'create' ? '+' : '~'} ${what} — will ${p.action}${p.action === 'update' ? `: ${p.differences.join('; ')}` : ''}`,
      )
  }

  const todo = plan.filter((p) => p.action !== 'ok')
  if (todo.length === 0) {
    console.log('\n✓ Nothing to do.')
    return 0
  }
  if (!apply) {
    console.log(`\n${todo.length} change(s) pending. Nothing was changed.`)
    return 0
  }

  for (const p of todo) {
    if (p.action === 'create') await store.createBucket(p.spec)
    else await store.updateBucket(p.spec)
    console.log(`  ✓ ${p.action}d ${p.spec.id}`)
  }
  console.log('\n✓ Buckets match server/platform/storage.ts.')
  return 0
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  main()
    .then((code) => process.exit(code))
    .catch((e) => {
      console.error('✗ ' + (e instanceof Error ? e.message : String(e)))
      process.exit(1)
    })
}
