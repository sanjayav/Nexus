/**
 * Supabase platform hardening (db/migrations/0501_supabase_platform.sql) and
 * the migration runner's row-level-security gate (db/migrate.ts).
 *
 *   NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/<any db> npm test
 *
 * The static block always runs. The Postgres block creates nexus_it_<random>
 * next to NEXUS_TEST_PG_URL, applies db/migrations, checks the result, then
 * drops the database.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { pgDescribe } from './pgHarness'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listMigrations, migrate, MIGRATIONS_DIR, RLS_REQUIRED_FROM, TABLES_WITHOUT_RLS_SQL } from '../../../db/migrate'

const ADMIN_URL = process.env.NEXUS_TEST_PG_URL
const run = pgDescribe

describe('migrations from 0501 on enable RLS for every table they create (static)', () => {
  const later = listMigrations().filter((m) => m.version >= RLS_REQUIRED_FROM)

  it('0501_supabase_platform exists and is the RLS cut-over point', () => {
    expect(later[0]?.version).toBe(RLS_REQUIRED_FROM)
  })

  for (const m of later) {
    it(`${m.file}: each CREATE TABLE has a matching ENABLE ROW LEVEL SECURITY`, () => {
      const sqlText = m.sql.replace(/--[^\n]*/g, '')
      const created = [
        ...sqlText.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi),
      ].map((x) => x[1].toLowerCase())
      for (const table of created) {
        const enabled = new RegExp(
          `ALTER\\s+TABLE\\s+(?:IF\\s+EXISTS\\s+)?(?:ONLY\\s+)?(?:public\\.)?"?${table}"?\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`,
          'i',
        )
        expect(sqlText, `${m.file} creates ${table} without enabling row-level security`).toMatch(enabled)
      }
    })
  }
})

run('Supabase platform migration (real Postgres)', () => {
  let dbName = ''
  let url = ''
  let tmp = ''
  type Client = {
    query: (t: string, p?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>
    end: () => Promise<void>
  }
  let db: Client

  const one = async (text: string, params: unknown[] = []) => (await db.query(text, params)).rows[0]

  beforeAll(async () => {
    const pg = (await import('pg')).default
    dbName = `nexus_it_${Math.random().toString(36).slice(2, 10)}`
    const admin = new pg.Client({ connectionString: ADMIN_URL })
    await admin.connect()
    await admin.query(`CREATE DATABASE ${dbName}`)
    await admin.end()
    const u = new URL(ADMIN_URL!)
    u.pathname = `/${dbName}`
    url = u.toString()
    await migrate(url)
    const client = new pg.Client({ connectionString: url })
    await client.connect()
    db = client as unknown as Client
  })

  afterAll(async () => {
    if (tmp) rmSync(tmp, { recursive: true, force: true })
    if (!dbName) return
    await db?.end().catch(() => {})
    const pg = (await import('pg')).default
    const admin = new pg.Client({ connectionString: ADMIN_URL })
    await admin.connect()
    await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`)
    await admin.end()
  })

  it('every table in schema public has row-level security enabled', async () => {
    const all = await db.query(`
      SELECT c.relname, c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')`)
    expect(all.rows.length).toBeGreaterThan(50)
    const off = all.rows.filter((r) => r.relrowsecurity !== true).map((r) => r.relname)
    expect(off).toEqual([])
    expect((await db.query(TABLES_WITHOUT_RLS_SQL)).rows).toEqual([])
  })

  it('RLS does not get in the way of the owner role the app connects as', async () => {
    const row = await one(`SELECT count(*)::int AS n FROM roles`)
    expect(typeof row.n).toBe('number')
  })

  it('adds the storage columns and lets a PDF live outside the row', async () => {
    const cols = await db.query(`
      SELECT table_name, column_name, is_nullable FROM information_schema.columns
       WHERE table_schema = 'public' AND (table_name, column_name) IN
             (('evidence', 'storage_path'), ('report_artifacts', 'pdf_storage_path'), ('report_artifacts', 'pdf_content'))`)
    const by = Object.fromEntries(cols.rows.map((r) => [`${r.table_name}.${r.column_name}`, r.is_nullable]))
    expect(by).toEqual({
      'evidence.storage_path': 'YES',
      'report_artifacts.pdf_storage_path': 'YES',
      'report_artifacts.pdf_content': 'YES',
    })
    const checks = await db.query(
      `SELECT conname FROM pg_constraint WHERE conname IN ('evidence_storage_one_place', 'report_artifacts_pdf_one_place') ORDER BY 1`,
    )
    expect(checks.rows.map((r) => r.conname)).toEqual(['evidence_storage_one_place', 'report_artifacts_pdf_one_place'])
  })

  it("the app's own functions are not executable by PUBLIC", async () => {
    const row = await one(`SELECT proacl::text AS acl FROM pg_proc WHERE proname = 'nexus_guard' LIMIT 1`)
    expect(String(row.acl)).not.toMatch(/(^|[{,])=X\//)
  })

  it('re-running 0501 is a no-op (idempotent statements)', async () => {
    const file = listMigrations().find((m) => m.version === RLS_REQUIRED_FROM)!
    await db.query(file.sql)
    expect((await db.query(TABLES_WITHOUT_RLS_SQL)).rows).toEqual([])
  })

  it('verify-cutover reads inside a read-only snapshot: counts work, writes are refused', async () => {
    const { openReadOnly, snapshot, compare } = await import('../../../scripts/verify-cutover')
    const ro = await openReadOnly(url)
    try {
      const a = await snapshot(ro)
      expect(a.tables.get('schema_migrations')).toBeGreaterThan(10)
      expect(a.lastMigration).toBeTruthy()
      expect(compare(a, a).mismatches).toEqual([])
      await expect(ro.query(`DELETE FROM schema_migrations WHERE version = 'none'`)).rejects.toThrow(
        /read-only transaction/,
      )
    } finally {
      await ro.query('ROLLBACK').catch(() => {})
      await ro.end()
    }
  })

  it('a later migration that creates a table without RLS fails and is rolled back', async () => {
    tmp = mkdtempSync(join(tmpdir(), 'nexus-rls-'))
    for (const m of listMigrations()) copyFileSync(join(MIGRATIONS_DIR, m.file), join(tmp, m.file))
    writeFileSync(
      join(tmp, '9998_rls_ok.sql'),
      'CREATE TABLE rls_probe_ok (id int);\nALTER TABLE rls_probe_ok ENABLE ROW LEVEL SECURITY;\n',
    )
    writeFileSync(join(tmp, '9999_rls_missing.sql'), 'CREATE TABLE rls_probe_missing (id int);\n')

    await expect(migrate(url, { dir: tmp })).rejects.toThrow(
      /9999_rls_missing\.sql.*without row-level security: rls_probe_missing/,
    )

    expect((await one(`SELECT to_regclass('public.rls_probe_ok') IS NOT NULL AS ok`)).ok).toBe(true)
    expect((await one(`SELECT to_regclass('public.rls_probe_missing') IS NULL AS gone`)).gone).toBe(true)
    const applied = await db.query(`SELECT version FROM schema_migrations WHERE version LIKE '999%' ORDER BY 1`)
    expect(applied.rows.map((r) => r.version)).toEqual(['9998_rls_ok'])
    expect(readFileSync(join(tmp, '9999_rls_missing.sql'), 'utf8')).toContain('rls_probe_missing')
  })
})
