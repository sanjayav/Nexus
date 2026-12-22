/**
 * Nexus migration runner.
 *
 *   npm run db:migrate              apply pending migrations
 *   npm run db:migrate -- --status  list applied / pending, change nothing
 *   npm run db:migrate -- --dry-run print what would run, change nothing
 *
 * - Migrations are `db/migrations/NNNN_name.sql`, applied in filename order.
 * - Each file runs in its own transaction together with its bookkeeping row in
 *   `schema_migrations(version, checksum, applied_at, duration_ms)`. A file whose
 *   first line is `-- nexus:no-transaction` runs outside a transaction (needed
 *   for e.g. CREATE INDEX CONCURRENTLY).
 * - A session advisory lock serialises concurrent runners (two CI jobs).
 * - An applied file whose contents changed is an error: write a new migration.
 * - Row-level security gate: from 0501_supabase_platform on, every table in
 *   schema public must have RLS enabled when a migration finishes, or that
 *   migration fails (and, when transactional, is rolled back). New tables must
 *   say `ALTER TABLE … ENABLE ROW LEVEL SECURITY` in the same file.
 * - Target: MIGRATE_DATABASE_URL, else DATABASE_URL. A non-local database is
 *   refused unless NODE_ENV=production (CI deploy job) or NEXUS_ALLOW_REMOTE_DB=1.
 *   On Supabase this must be a SESSION connection (direct db.<ref>.supabase.co:5432,
 *   or the Supavisor session pooler on port 5432) — the advisory lock and the
 *   per-file transactions need one server session; the transaction pooler (6543)
 *   cannot hold them.
 *
 * Uses one node-postgres Client; TLS follows `sslmode` / DATABASE_CA_CERT
 * exactly like the app (server/platform/pgSql.ts resolveSsl).
 */
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isLocalDbUrl, resolveSsl, stripSslParams } from '../server/platform/pgSql.js'

export const MIGRATIONS_DIR = join(resolve(dirname(fileURLToPath(import.meta.url))), 'migrations')
const LOCK_KEY = 7_413_190_2026 // arbitrary, stable

/** First migration after which every table in schema public must have row-level security. */
export const RLS_REQUIRED_FROM = '0501_supabase_platform'

/** Tables in schema public without row-level security (extension-owned tables excluded). */
export const TABLES_WITHOUT_RLS_SQL = `
  SELECT c.relname AS table_name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public'
     AND c.relkind IN ('r', 'p')
     AND NOT c.relrowsecurity
     AND NOT EXISTS (SELECT 1 FROM pg_depend d
                      WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e')
   ORDER BY 1`

export interface MigrationFile {
  version: string
  file: string
  sql: string
  checksum: string
  transactional: boolean
}

/** A migration that failed and was rolled back; `cause` keeps the Postgres error (SQLSTATE, position). */
export class MigrationError extends Error {
  override readonly name = 'MigrationError'
  constructor(message: string, cause: unknown) {
    super(message, { cause })
  }
}

export interface MigrateResult {
  applied: string[]
  skipped: string[]
  pending: string[]
}

export function listMigrations(dir = MIGRATIONS_DIR): MigrationFile[] {
  return readdirSync(dir)
    .filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f))
    .sort()
    .map((file) => {
      const sql = readFileSync(join(dir, file), 'utf8')
      return {
        version: file.replace(/\.sql$/, ''),
        file,
        sql,
        checksum: createHash('sha256').update(sql).digest('hex'),
        transactional: !/^--\s*nexus:no-transaction/.test(sql),
      }
    })
}

/** Throws unless the target is local, or remote use is explicitly allowed. */
export function assertMigrationTarget(url: string, env: Record<string, string | undefined> = process.env): void {
  if (isLocalDbUrl(url)) return
  if (env.NODE_ENV === 'production' || env.NEXUS_ALLOW_REMOTE_DB === '1') return
  let host = '(unparseable)'
  try {
    host = new URL(url).hostname
  } catch {
    /* keep */
  }
  throw new Error(
    `Refusing to migrate a non-local database (host=${host}). ` +
      'Production migrations run in CI with NODE_ENV=production; set NEXUS_ALLOW_REMOTE_DB=1 only for a deliberate one-off (e.g. a Supabase branch).',
  )
}

type PgClient = {
  query: (text: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>
  end: () => Promise<void>
  connect: () => Promise<void>
}

async function connect(url: string): Promise<PgClient> {
  const pg = await import('pg')
  const Client = (pg.default ?? pg).Client
  const client = new Client({
    connectionString: stripSslParams(url),
    ssl: resolveSsl(url),
    connectionTimeoutMillis: 15_000,
  }) as unknown as PgClient
  await client.connect()
  await client.query("SET client_min_messages = 'warning'")
  return client
}

export async function migrate(
  url: string,
  opts: { dryRun?: boolean; statusOnly?: boolean; log?: (m: string) => void; dir?: string } = {},
): Promise<MigrateResult> {
  const log = opts.log ?? (() => {})
  const files = listMigrations(opts.dir)
  const client = await connect(url)
  const result: MigrateResult = { applied: [], skipped: [], pending: [] }
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY])
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      checksum TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      duration_ms INTEGER
    )`)
    const { rows } = await client.query('SELECT version, checksum FROM schema_migrations')
    const done = new Map(rows.map((r) => [String(r.version), String(r.checksum)]))

    for (const m of files) {
      const prior = done.get(m.version)
      if (prior) {
        if (prior !== m.checksum) {
          throw new Error(
            `Migration ${m.file} was already applied but its contents changed (checksum mismatch). Add a new migration instead of editing an applied one.`,
          )
        }
        result.skipped.push(m.version)
        continue
      }
      result.pending.push(m.version)
    }

    if (opts.statusOnly || opts.dryRun) {
      for (const v of result.skipped) log(`  ✓ applied   ${v}`)
      for (const v of result.pending) log(`  · pending   ${v}`)
      return result
    }

    for (const version of result.pending) {
      const m = files.find((f) => f.version === version)!
      const t0 = Date.now()
      if (m.transactional) {
        await client.query('BEGIN')
        try {
          await client.query(m.sql)
          await assertRowLevelSecurity(client, m)
          await client.query('INSERT INTO schema_migrations (version, checksum, duration_ms) VALUES ($1, $2, $3)', [
            m.version,
            m.checksum,
            Date.now() - t0,
          ])
          await client.query('COMMIT')
        } catch (e) {
          await client.query('ROLLBACK').catch(() => {})
          throw new MigrationError(
            `Migration ${m.file} failed and was rolled back: ${e instanceof Error ? e.message : String(e)}`,
            e,
          )
        }
      } else {
        await client.query(m.sql)
        await assertRowLevelSecurity(client, m)
        await client.query('INSERT INTO schema_migrations (version, checksum, duration_ms) VALUES ($1, $2, $3)', [
          m.version,
          m.checksum,
          Date.now() - t0,
        ])
      }
      result.applied.push(m.version)
      log(`  ✓ applied   ${m.version} (${Date.now() - t0} ms)`)
    }
    return result
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => {})
    await client.end().catch(() => {})
  }
}

/** Fails a migration (≥ RLS_REQUIRED_FROM) that leaves a public table without row-level security. */
async function assertRowLevelSecurity(client: PgClient, m: MigrationFile): Promise<void> {
  if (m.version < RLS_REQUIRED_FROM) return
  const { rows } = await client.query(TABLES_WITHOUT_RLS_SQL)
  if (rows.length === 0) return
  const names = rows.map((r) => String(r.table_name)).join(', ')
  throw new Error(
    `${m.file} leaves table(s) in schema public without row-level security: ${names}. ` +
      'Add `ALTER TABLE <name> ENABLE ROW LEVEL SECURITY;` for each new table in the same migration.',
  )
}

/** Latest applied version, or null — used by /api/health. */
export async function schemaVersion(
  query: (q: string) => Promise<Array<Record<string, unknown>>>,
): Promise<string | null> {
  try {
    const rows = await query('SELECT max(version) AS v FROM schema_migrations')
    return (rows[0]?.v as string | null) ?? null
  } catch {
    return null
  }
}

// ── CLI ─────────────────────────────────────────────────────────────────────
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const { loadLocalEnv, dbHost } = await import('../scripts/_env.js')
  loadLocalEnv('db/migrate.ts')
  const url = process.env.MIGRATE_DATABASE_URL || process.env.DATABASE_URL
  if (!url) {
    console.error('✗ MIGRATE_DATABASE_URL / DATABASE_URL not set (see .env.local.example).')
    process.exit(1)
  }
  try {
    assertMigrationTarget(url)
  } catch (e) {
    console.error('✗ ' + (e instanceof Error ? e.message : String(e)))
    process.exit(1)
  }
  const statusOnly = process.argv.includes('--status')
  const dryRun = process.argv.includes('--dry-run')
  console.log(`▶ db:migrate → ${dbHost(url)}${statusOnly ? ' (status)' : dryRun ? ' (dry run)' : ''}`)
  migrate(url, { statusOnly, dryRun, log: (m) => console.log(m) })
    .then((r) => {
      console.log(
        `✓ ${r.applied.length} applied, ${r.skipped.length} already applied, ${statusOnly || dryRun ? r.pending.length : 0} pending`,
      )
      process.exit(0)
    })
    .catch((e) => {
      console.error('✗ ' + (e instanceof Error ? e.message : String(e)))
      process.exit(1)
    })
}
