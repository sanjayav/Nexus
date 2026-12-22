/**
 * Compare two databases after a copy (production cut-over: old Postgres →
 * Supabase). READ-ONLY on both sides.
 *
 *   SOURCE_DATABASE_URL=<old database> TARGET_DATABASE_URL=<Supabase session/direct URL> \
 *     npm run db:verify-cutover
 *
 * For every table in schema public: exact row counts on both sides. For every
 * sequence: last_value (a sequence that did not come across would hand out ids
 * that already exist). Also the last applied migration on each side.
 *
 * Safety: each side runs inside BEGIN TRANSACTION READ ONLY (REPEATABLE READ,
 * so every count comes from one snapshot) with default_transaction_read_only
 * on; the script issues only SELECTs and never commits anything. The URLs come
 * from the shell only — no dotenv files, never DATABASE_URL — and the two must
 * differ.
 *
 * Expected differences after `db:migrate` on the target: schema_migrations has
 * the newer rows (0501+), and tables created by those migrations exist only on
 * the target. Both are reported as "expected", not as mismatches.
 * Exit code: 0 when everything else matches, 1 otherwise.
 */
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { firstRow, resolveSsl, stripSslParams } from '../server/platform/pgSql.js'

type Client = {
  query: (text: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>
  connect: () => Promise<void>
  end: () => Promise<void>
}

export interface Snapshot {
  tables: Map<string, number>
  sequences: Map<string, string | null>
  lastMigration: string | null
}

export interface CutoverReport {
  mismatches: string[]
  expected: string[]
  matched: number
}

const ident = (name: string) => '"' + name.replace(/"/g, '""') + '"'

/** A connection inside a READ ONLY, REPEATABLE READ transaction (writes are refused by the server). */
export async function openReadOnly(url: string): Promise<Client> {
  const pg = (await import('pg')).default
  const client = new pg.Client({
    connectionString: stripSslParams(url),
    ssl: resolveSsl(url),
    connectionTimeoutMillis: 15_000,
  }) as unknown as Client
  await client.connect()
  await client.query('SET default_transaction_read_only = on')
  await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
  return client
}

/** Row counts, sequence positions and the last migration, read inside the caller's read-only transaction. */
export async function snapshot(client: Pick<Client, 'query'>): Promise<Snapshot> {
  const tables = new Map<string, number>()
  const { rows: tableRows } = await client.query(`
    SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
       AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e')
     ORDER BY 1`)
  for (const r of tableRows) {
    const name = String(r.name)
    const { rows } = await client.query(`SELECT count(*)::bigint AS n FROM public.${ident(name)}`)
    tables.set(name, Number(firstRow(rows, `count of ${name}`).n))
  }
  const sequences = new Map<string, string | null>()
  const { rows: seqRows } = await client.query(
    `SELECT sequencename AS name, last_value::text AS v FROM pg_sequences WHERE schemaname = 'public' ORDER BY 1`,
  )
  for (const r of seqRows) sequences.set(String(r.name), r.v == null ? null : String(r.v))
  let lastMigration: string | null = null
  if (tables.has('schema_migrations')) {
    const { rows } = await client.query('SELECT max(version) AS v FROM schema_migrations')
    lastMigration = (rows[0]?.v as string | null) ?? null
  }
  return { tables, sequences, lastMigration }
}

/** Compare a source snapshot with the target. `targetOnlyTables` are tables later migrations created. */
export function compare(
  source: Snapshot,
  target: Snapshot,
  targetOnlyTables: ReadonlySet<string> = new Set(),
): CutoverReport {
  const mismatches: string[] = []
  const expected: string[] = []
  let matched = 0
  for (const [name, n] of source.tables) {
    if (!target.tables.has(name)) {
      mismatches.push(`table ${name}: missing on the target (${n} rows on the source)`)
      continue
    }
    const m = target.tables.get(name)!
    if (name === 'schema_migrations') {
      if (m >= n) expected.push(`schema_migrations: ${n} → ${m} rows (migrations applied after the copy)`)
      else mismatches.push(`schema_migrations: target has fewer rows (${m}) than the source (${n})`)
      continue
    }
    if (m === n) matched++
    else mismatches.push(`table ${name}: ${n} rows on the source, ${m} on the target`)
  }
  for (const [name, m] of target.tables) {
    if (source.tables.has(name)) continue
    if (targetOnlyTables.has(name))
      expected.push(`table ${name}: only on the target (${m} rows; created by a later migration)`)
    else mismatches.push(`table ${name}: only on the target (${m} rows)`)
  }
  for (const [name, v] of source.sequences) {
    if (!target.sequences.has(name)) {
      mismatches.push(`sequence ${name}: missing on the target`)
      continue
    }
    const t = target.sequences.get(name) ?? null
    // The target may have moved on if it already took writes; behind the source is the danger.
    if (v !== null && (t === null || BigInt(t) < BigInt(v)))
      mismatches.push(`sequence ${name}: source at ${v}, target at ${t ?? 'unset'}`)
  }
  return { mismatches, expected, matched }
}

async function main(): Promise<number> {
  const source = process.env.SOURCE_DATABASE_URL?.trim()
  const target = process.env.TARGET_DATABASE_URL?.trim()
  if (!source || !target) {
    console.error(
      '✗ Set SOURCE_DATABASE_URL (the old database) and TARGET_DATABASE_URL (Supabase, session or direct connection) in the shell.',
    )
    return 1
  }
  if (stripSslParams(source) === stripSslParams(target)) {
    console.error('✗ SOURCE_DATABASE_URL and TARGET_DATABASE_URL are the same database.')
    return 1
  }
  const host = (u: string) => new URL(u).host
  console.log(`▶ verify cut-over (read-only)\n  source ${host(source)}\n  target ${host(target)}\n`)

  const [s, t] = await Promise.all([openReadOnly(source), openReadOnly(target)])
  try {
    const [a, b] = await Promise.all([snapshot(s), snapshot(t)])
    // Tables that exist only because the target ran newer migrations.
    const { listMigrations } = await import('../db/migrate.js')
    const newer = listMigrations().filter((m) => !a.lastMigration || m.version > a.lastMigration)
    const created = new Set(
      newer.flatMap((m) =>
        [...m.sql.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"?([a-z_][a-z0-9_]*)"?/gi)].flatMap(
          ([, table]) => (table ? [table.toLowerCase()] : []),
        ),
      ),
    )
    const report = compare(a, b, created)

    console.log(`  last migration: source ${a.lastMigration ?? '(none)'}, target ${b.lastMigration ?? '(none)'}`)
    console.log(`  ${report.matched} table(s) match, ${a.sequences.size} sequence(s) checked\n`)
    for (const e of report.expected) console.log(`  · ${e}`)
    for (const m of report.mismatches) console.log(`  ✗ ${m}`)
    if (report.mismatches.length) {
      console.log(`\n✗ ${report.mismatches.length} mismatch(es). Do not switch traffic until they are explained.`)
      return 1
    }
    console.log('\n✓ Row counts and sequences match.')
    return 0
  } finally {
    await Promise.all(
      [s, t].map((c) =>
        c
          .query('ROLLBACK')
          .catch(() => {})
          .then(() => c.end()),
      ),
    )
  }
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
