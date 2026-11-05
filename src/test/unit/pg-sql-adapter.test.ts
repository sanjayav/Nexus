/**
 * Neon-compatible node-postgres adapter (api/_pgSql.ts) + local env guard
 * (scripts/_env.ts).
 *
 * The unit block uses a fake pool, so it always runs. The integration block
 * runs against a real Postgres only when NEXUS_TEST_PG_URL is set, e.g.
 *   NEXUS_TEST_PG_URL=postgresql://kick@localhost:5432/nexus_dev npx vitest run pg-sql-adapter
 */
import { describe, it, expect, afterAll } from 'vitest'
import { compileTemplate, createPgSql, isLocalDbUrl, shouldUsePg, type PoolLike } from '../../../api/_pgSql'
import { assertNoRemoteDb, isRemoteNeonUrl } from '../../../scripts/_env'

type Call = { client: number | 'pool'; text: string; values?: unknown[]; rowMode?: string }

function fakePool(opts: { failOn?: RegExp } = {}) {
  const calls: Call[] = []
  let clients = 0
  const released: number[] = []
  const exec = (client: number | 'pool', cfg: string | { text: string; values?: unknown[]; rowMode?: string }) => {
    const c = typeof cfg === 'string' ? { text: cfg } : cfg
    calls.push({ client, text: c.text, values: c.values, rowMode: c.rowMode })
    if (opts.failOn && opts.failOn.test(c.text)) return Promise.reject(new Error('boom: ' + c.text))
    return Promise.resolve({
      rows: [{ text: c.text, values: c.values }],
      fields: [], rowCount: 1, command: 'SELECT',
    })
  }
  const pool: PoolLike = {
    query: (cfg) => exec('pool', cfg) as never,
    connect: async () => {
      const id = ++clients
      return {
        query: ((cfg: never) => exec(id, cfg)) as never,
        release: (() => { released.push(id) }) as never,
      }
    },
  }
  return { pool, calls, released }
}

describe('compileTemplate — tagged template → $1..$n', () => {
  const t = (s: TemplateStringsArray, ...v: unknown[]) => compileTemplate(s, v)

  it('numbers each interpolation as a bound parameter', () => {
    const id = 'abc'; const n = 5
    expect(t`SELECT * FROM users WHERE id = ${id} AND n > ${n}`).toEqual({
      text: 'SELECT * FROM users WHERE id = $1 AND n > $2',
      params: ['abc', 5],
    })
  })

  it('leaves a parameter-free query untouched', () => {
    expect(t`SELECT 1`).toEqual({ text: 'SELECT 1', params: [] })
  })

  it('passes arrays, objects, null and Dates through as params (pg serialises them like Neon)', () => {
    const ids = ['a', 'b']; const meta = { k: 1 }; const d = new Date('2026-01-01T00:00:00Z')
    const q = t`UPDATE x SET meta = ${meta}, at = ${d}, note = ${null} WHERE id = ANY(${ids})`
    expect(q.text).toBe('UPDATE x SET meta = $1, at = $2, note = $3 WHERE id = ANY($4)')
    expect(q.params).toEqual([meta, d, null, ids])
  })

  it('never inlines string values (injection safety)', () => {
    const evil = "'; DROP TABLE users; --"
    const q = t`SELECT ${evil}`
    expect(q.text).toBe('SELECT $1')
    expect(q.params).toEqual([evil])
  })
})

describe('createPgSql — Neon-compatible surface', () => {
  it('splices sql.unsafe() raw SQL and nested fragments, renumbering params', async () => {
    const { pool, calls } = fakePool()
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    const where = sql`org_id = ${'o1'} AND status = ${'open'}`
    await sql`SELECT ${sql.unsafe('"col"')} FROM t WHERE id = ${7} AND ${where} LIMIT ${10}`
    expect(calls[0].text).toBe('SELECT "col" FROM t WHERE id = $1 AND org_id = $2 AND status = $3 LIMIT $4')
    expect(calls[0].values).toEqual([7, 'o1', 'open', 10])
  })

  it('returns rows (not a QueryResult) and is lazy: runs once, only when awaited', async () => {
    const { pool, calls } = fakePool()
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    const q = sql`SELECT ${1}`
    await Promise.resolve()
    expect(calls).toHaveLength(0)
    const rows = await q
    const again = await q
    expect(calls).toHaveLength(1)
    expect(Array.isArray(rows)).toBe(true)
    expect(rows).toBe(again)
  })

  it('supports .catch / .finally chaining like a promise', async () => {
    const { pool } = fakePool({ failOn: /FAIL/ })
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    const caught = await sql`FAIL`.catch(e => (e as Error).message)
    expect(caught).toMatch(/boom/)
    let fin = false
    await sql`SELECT 1`.finally(() => { fin = true })
    expect(fin).toBe(true)
  })

  it('sql.query(text, params) sends text and params verbatim', async () => {
    const { pool, calls } = fakePool()
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    await sql.query('UPDATE t SET a = $1 WHERE id = $2', ['v', 3])
    expect(calls[0]).toMatchObject({ text: 'UPDATE t SET a = $1 WHERE id = $2', values: ['v', 3] })
  })

  it('honours fullResults and arrayMode', async () => {
    const { pool, calls } = fakePool()
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    const full = await sql.query('SELECT 1', [], { fullResults: true, arrayMode: true }) as unknown as { rows: unknown[]; rowCount: number }
    expect(full.rowCount).toBe(1)
    expect(Array.isArray(full.rows)).toBe(true)
    expect(calls[0].rowMode).toBe('array')
  })

  it('rejects being called as a plain function (Neon 1.x parity)', () => {
    const sql = createPgSql('postgresql://localhost/x', () => fakePool().pool)
    expect(() => (sql as unknown as (s: string) => unknown)('SELECT 1')).toThrow(/tagged template/)
  })
})

describe('createPgSql — transaction()', () => {
  it('runs callback queries in order on ONE client between BEGIN and COMMIT, returning rows per query', async () => {
    const { pool, calls, released } = fakePool()
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    const results = await sql.transaction(txn => [1, 2, 3].map(i => txn`INSERT INTO t VALUES (${i})`))
    expect(calls.map(c => c.text)).toEqual([
      'BEGIN',
      'INSERT INTO t VALUES ($1)', 'INSERT INTO t VALUES ($1)', 'INSERT INTO t VALUES ($1)',
      'COMMIT',
    ])
    expect(calls.map(c => c.values?.[0]).slice(1, 4)).toEqual([1, 2, 3])
    expect(new Set(calls.map(c => c.client))).toEqual(new Set([1]))
    expect(results).toHaveLength(3)
    expect(released).toEqual([1])
  })

  it('accepts a pre-built array of lazy queries (built with the outer sql)', async () => {
    const { pool, calls } = fakePool()
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    await sql.transaction([sql`SELECT ${1}`, sql.query('SELECT $1', [2])])
    expect(calls.map(c => c.text)).toEqual(['BEGIN', 'SELECT $1', 'SELECT $1', 'COMMIT'])
    expect(calls.every(c => c.client === 1)).toBe(true)
  })

  it('rolls back, releases the client and rethrows when a statement fails; later statements never run', async () => {
    const { pool, calls, released } = fakePool({ failOn: /second/ })
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    await expect(sql.transaction(txn => [txn`first`, txn`second`, txn`third`])).rejects.toThrow(/boom: second/)
    expect(calls.map(c => c.text)).toEqual(['BEGIN', 'first', 'second', 'ROLLBACK'])
    expect(released).toEqual([1])
  })

  it('applies isolation level / read-only / deferrable to BEGIN', async () => {
    const { pool, calls } = fakePool()
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    await sql.transaction(txn => [txn`SELECT 1`], { isolationLevel: 'RepeatableRead', readOnly: true, deferrable: true })
    expect(calls[0].text).toBe('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY DEFERRABLE')
  })

  it('refuses a query that already executed outside the transaction', async () => {
    const { pool } = fakePool()
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    const q = sql`SELECT 1`
    await q
    await expect(sql.transaction([q])).rejects.toThrow(/already executed/)
  })

  it('makes awaiting a txn query inside the callback an error (Neon transactions are non-interactive)', async () => {
    const { pool } = fakePool()
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    let inner: unknown
    await sql.transaction(txn => {
      const q = txn`SELECT 1`
      inner = q.then(() => 'ran', e => (e as Error).message)
      return []
    })
    expect(await inner).toMatch(/must be returned from the callback/)
  })
})

describe('driver selection', () => {
  it('detects local URLs', () => {
    expect(isLocalDbUrl('postgresql://kick@localhost:5432/nexus_dev')).toBe(true)
    expect(isLocalDbUrl('postgres://u:p@127.0.0.1/db')).toBe(true)
    expect(isLocalDbUrl('postgres://u@[::1]:5432/db')).toBe(true)
    expect(isLocalDbUrl('postgresql:///nexus_dev?host=/tmp')).toBe(true)
    expect(isLocalDbUrl('postgresql://u:p@ep-x-123.eu-central-1.aws.neon.tech/neondb?sslmode=require')).toBe(false)
    expect(isLocalDbUrl('not a url')).toBe(false)
  })

  it('NEXUS_DB_DRIVER overrides host detection', () => {
    const neonUrl = 'postgresql://u@ep-x.aws.neon.tech/db'
    expect(shouldUsePg(neonUrl, {})).toBe(false)
    expect(shouldUsePg(neonUrl, { NEXUS_DB_DRIVER: 'pg' })).toBe(true)
    expect(shouldUsePg('postgresql://localhost/db', { NEXUS_DB_DRIVER: 'neon' })).toBe(false)
    expect(shouldUsePg('postgresql://localhost/db', {})).toBe(true)
  })
})

describe('local env guard (scripts/_env.ts)', () => {
  const neonUrl = 'postgresql://u:p@ep-x-123.eu-central-1.aws.neon.tech/neondb?sslmode=require'

  it('recognises Neon hosts', () => {
    expect(isRemoteNeonUrl(neonUrl)).toBe(true)
    expect(isRemoteNeonUrl('postgresql://u@ep-x.c-2.us-east-1.aws.neon.com/db')).toBe(true)
    expect(isRemoteNeonUrl('postgresql://kick@localhost:5432/nexus_dev')).toBe(false)
    expect(isRemoteNeonUrl('postgresql://u@notneon.tech.example.com/db')).toBe(false)
    expect(isRemoteNeonUrl(undefined)).toBe(false)
  })

  it('refuses a Neon DATABASE_URL (or EU/APAC) outside production', () => {
    expect(() => assertNoRemoteDb({ DATABASE_URL: neonUrl })).toThrow(/Refusing to run/)
    expect(() => assertNoRemoteDb({ DATABASE_URL: 'postgresql://localhost/db', DATABASE_URL_EU: neonUrl })).toThrow(/DATABASE_URL_EU/)
    expect(() => assertNoRemoteDb({ DATABASE_URL: neonUrl, NODE_ENV: 'development' })).toThrow()
  })

  it('allows local URLs, NODE_ENV=production, or an explicit NEXUS_ALLOW_REMOTE_DB=1', () => {
    expect(() => assertNoRemoteDb({ DATABASE_URL: 'postgresql://kick@localhost:5432/nexus_dev' })).not.toThrow()
    expect(() => assertNoRemoteDb({ DATABASE_URL: neonUrl, NODE_ENV: 'production' })).not.toThrow()
    expect(() => assertNoRemoteDb({ DATABASE_URL: neonUrl, NEXUS_ALLOW_REMOTE_DB: '1' })).not.toThrow()
    expect(() => assertNoRemoteDb({ DATABASE_URL: neonUrl, NEXUS_ALLOW_REMOTE_DB: 'true' })).toThrow()
  })
})

const PG_URL = process.env.NEXUS_TEST_PG_URL
describe.skipIf(!PG_URL || !isLocalDbUrl(PG_URL))('integration — real local Postgres', () => {
  const sql = createPgSql(PG_URL ?? '')
  const table = `pgsql_adapter_test_${process.pid}`
  afterAll(async () => {
    await sql.query(`DROP TABLE IF EXISTS ${table}`)
    await sql.end()
  })

  it('round-trips params and types like Neon (int8/numeric as string, jsonb as object, arrays)', async () => {
    const rows = await sql`SELECT ${42}::int AS i, ${'9007199254740993'}::int8 AS big, ${'1.50'}::numeric AS num,
      ${{ a: [1, 2] }}::jsonb AS j, ${['x', 'y']}::text[] AS arr, ${null}::text AS nul` as Array<Record<string, unknown>>
    expect(rows[0]).toEqual({ i: 42, big: '9007199254740993', num: '1.50', j: { a: [1, 2] }, arr: ['x', 'y'], nul: null })
  })

  it('transaction is atomic: a failing statement rolls back earlier ones', async () => {
    await sql.query(`CREATE TABLE IF NOT EXISTS ${table} (id int PRIMARY KEY)`)
    await expect(sql.transaction(txn => [
      txn.query(`INSERT INTO ${table} VALUES ($1)`, [1]),
      txn.query(`INSERT INTO ${table} VALUES ($1)`, [1]), // duplicate key → error
    ])).rejects.toThrow(/duplicate key/)
    const after = await sql.query(`SELECT count(*)::int AS n FROM ${table}`) as Array<{ n: number }>
    expect(after[0].n).toBe(0)

    const ok = await sql.transaction(txn => [
      txn.query(`INSERT INTO ${table} VALUES ($1) RETURNING id`, [1]),
      txn.query(`INSERT INTO ${table} VALUES ($1) RETURNING id`, [2]),
    ]) as Array<Array<{ id: number }>>
    expect(ok.map(r => r[0].id)).toEqual([1, 2])
  })
})
