/**
 * The node-postgres `sql` client (server/platform/pgSql.ts): template compilation,
 * pooler-safe execution, TLS / pool configuration, and the local env guard
 * (scripts/_env.ts).
 *
 * The unit block uses a fake pool, so it always runs. The integration block
 * runs against a real Postgres only when NEXUS_TEST_PG_URL is set, e.g.
 *   NEXUS_TEST_PG_URL=postgresql://kick@localhost:5432/nexus_dev npx vitest run pg-sql-adapter
 */
import { describe, it, expect, afterAll } from 'vitest'
import {
  compileTemplate,
  createPgSql,
  firstRow,
  isLocalDbUrl,
  pgConnectionConfig,
  resolveSsl,
  stripSslParams,
  readCaCert,
  type PoolLike,
} from '../../../server/platform/pgSql'
import { assertNoRemoteDb, isRemoteDbUrl, envFilesFor, LOCAL_ENV_FILE, BASE_ENV_FILE } from '../../../scripts/_env'

type Call = { client: number | 'pool'; text: string; values?: unknown[]; rowMode?: string }

function fakePool(opts: { failOn?: RegExp; failRollback?: boolean } = {}) {
  const calls: Call[] = []
  let clients = 0
  const released: number[] = []
  const destroyed: number[] = []
  const configs: Array<Record<string, unknown>> = []
  const exec = (client: number | 'pool', cfg: string | { text: string; values?: unknown[]; rowMode?: string }) => {
    const c = typeof cfg === 'string' ? { text: cfg } : cfg
    configs.push(c as Record<string, unknown>)
    calls.push({ client, text: c.text, values: c.values, rowMode: c.rowMode })
    if (opts.failRollback && c.text === 'ROLLBACK') return Promise.reject(new Error('connection terminated'))
    if (opts.failOn && opts.failOn.test(c.text)) return Promise.reject(new Error('boom: ' + c.text))
    return Promise.resolve({
      rows: [{ text: c.text, values: c.values }],
      fields: [],
      rowCount: 1,
      command: 'SELECT',
    })
  }
  const pool: PoolLike = {
    query: (cfg) => exec('pool', cfg) as never,
    connect: async () => {
      const id = ++clients
      return {
        query: ((cfg: never) => exec(id, cfg)) as never,
        release: ((err?: Error) => {
          released.push(id)
          if (err) destroyed.push(id)
        }) as never,
      }
    },
  }
  return { pool, calls, released, destroyed, configs }
}

describe('compileTemplate — tagged template → $1..$n', () => {
  const t = (s: TemplateStringsArray, ...v: unknown[]) => compileTemplate(s, v)

  it('numbers each interpolation as a bound parameter', () => {
    const id = 'abc'
    const n = 5
    expect(t`SELECT * FROM users WHERE id = ${id} AND n > ${n}`).toEqual({
      text: 'SELECT * FROM users WHERE id = $1 AND n > $2',
      params: ['abc', 5],
    })
  })

  it('leaves a parameter-free query untouched', () => {
    expect(t`SELECT 1`).toEqual({ text: 'SELECT 1', params: [] })
  })

  it('passes arrays, objects, null and Dates through as params (pg serialises them natively)', () => {
    const ids = ['a', 'b']
    const meta = { k: 1 }
    const d = new Date('2026-01-01T00:00:00Z')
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

describe('firstRow — a row guaranteed by construction', () => {
  it('returns the first row', () => {
    const rows = [{ id: 'a' }, { id: 'b' }]
    expect(firstRow(rows, 'INSERT INTO t')).toBe(rows[0])
  })

  it('keeps falsy rows (only a missing row is an error)', () => {
    expect(firstRow([0], 'SELECT count')).toBe(0)
    expect(firstRow([null], 'SELECT x')).toBeNull()
  })

  it('throws a descriptive error naming the statement when there is no row', () => {
    expect(() => firstRow([], 'INSERT INTO api_keys')).toThrow(
      'pgSql: expected a row from INSERT INTO api_keys, got none',
    )
  })
})

describe('createPgSql — query surface', () => {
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
    const caught = await sql`FAIL`.catch((e) => (e as Error).message)
    expect(caught).toMatch(/boom/)
    let fin = false
    await sql`SELECT 1`.finally(() => {
      fin = true
    })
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
    const full = (await sql.query('SELECT 1', [], { fullResults: true, arrayMode: true })) as unknown as {
      rows: unknown[]
      rowCount: number
    }
    expect(full.rowCount).toBe(1)
    expect(Array.isArray(full.rows)).toBe(true)
    expect(calls[0].rowMode).toBe('array')
  })

  it('never names a statement (named prepared statements break the Supavisor transaction pooler)', async () => {
    const { pool, configs } = fakePool()
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    await sql`SELECT ${1}`
    await sql.query('SELECT $1', [2])
    await sql.transaction((txn) => [txn`SELECT ${3}`])
    expect(configs.length).toBeGreaterThan(3)
    for (const c of configs) expect(c).not.toHaveProperty('name')
  })

  it('rejects being called as a plain function (injection guard)', () => {
    const sql = createPgSql('postgresql://localhost/x', () => fakePool().pool)
    expect(() => (sql as unknown as (s: string) => unknown)('SELECT 1')).toThrow(/tagged template/)
  })
})

describe('createPgSql — transaction()', () => {
  it('runs callback queries in order on ONE client between BEGIN and COMMIT, returning rows per query', async () => {
    const { pool, calls, released } = fakePool()
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    const results = await sql.transaction((txn) => [1, 2, 3].map((i) => txn`INSERT INTO t VALUES (${i})`))
    expect(calls.map((c) => c.text)).toEqual([
      'BEGIN',
      'INSERT INTO t VALUES ($1)',
      'INSERT INTO t VALUES ($1)',
      'INSERT INTO t VALUES ($1)',
      'COMMIT',
    ])
    expect(calls.map((c) => c.values?.[0]).slice(1, 4)).toEqual([1, 2, 3])
    expect(new Set(calls.map((c) => c.client))).toEqual(new Set([1]))
    expect(results).toHaveLength(3)
    expect(released).toEqual([1])
  })

  it('accepts a pre-built array of lazy queries (built with the outer sql)', async () => {
    const { pool, calls } = fakePool()
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    await sql.transaction([sql`SELECT ${1}`, sql.query('SELECT $1', [2])])
    expect(calls.map((c) => c.text)).toEqual(['BEGIN', 'SELECT $1', 'SELECT $1', 'COMMIT'])
    expect(calls.every((c) => c.client === 1)).toBe(true)
  })

  it('rolls back, releases the client and rethrows when a statement fails; later statements never run', async () => {
    const { pool, calls, released } = fakePool({ failOn: /second/ })
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    await expect(sql.transaction((txn) => [txn`first`, txn`second`, txn`third`])).rejects.toThrow(/boom: second/)
    expect(calls.map((c) => c.text)).toEqual(['BEGIN', 'first', 'second', 'ROLLBACK'])
    expect(released).toEqual([1])
  })

  it('applies isolation level / read-only / deferrable to BEGIN', async () => {
    const { pool, calls } = fakePool()
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    await sql.transaction((txn) => [txn`SELECT 1`], {
      isolationLevel: 'RepeatableRead',
      readOnly: true,
      deferrable: true,
    })
    expect(calls[0].text).toBe('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY DEFERRABLE')
  })

  it('refuses a query that already executed outside the transaction', async () => {
    const { pool } = fakePool()
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    const q = sql`SELECT 1`
    await q
    await expect(sql.transaction([q])).rejects.toThrow(/already executed/)
  })

  it('destroys (never reuses) a client whose ROLLBACK failed', async () => {
    const { pool, released, destroyed } = fakePool({ failOn: /second/, failRollback: true })
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    await expect(sql.transaction((txn) => [txn`first`, txn`second`])).rejects.toThrow(/boom: second/)
    expect(released).toEqual([1])
    expect(destroyed).toEqual([1])
  })

  it('a clean transaction returns its client to the pool intact', async () => {
    const { pool, destroyed } = fakePool()
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    await sql.transaction((txn) => [txn`SELECT 1`])
    expect(destroyed).toEqual([])
  })

  it('makes awaiting a txn query inside the callback an error (transactions are non-interactive)', async () => {
    const { pool } = fakePool()
    const sql = createPgSql('postgresql://localhost/x', () => pool)
    let inner: unknown
    await sql.transaction((txn) => {
      const q = txn`SELECT 1`
      inner = q.then(
        () => 'ran',
        (e) => (e as Error).message,
      )
      return []
    })
    expect(await inner).toMatch(/must be returned from the callback/)
  })
})

const SUPABASE_POOLER = 'postgresql://postgres.abcdefghijklmnop:pw@aws-0-eu-west-2.pooler.supabase.com:6543/postgres'
const SUPABASE_DIRECT = 'postgresql://postgres:pw@db.abcdefghijklmnop.supabase.co:5432/postgres'
// Single-line env form: newlines escaped as \\n, as Vercel env values often are.
const PEM = '-----BEGIN CERTIFICATE-----\\nMIIBdummy\\n-----END CERTIFICATE-----'

describe('local URL detection', () => {
  it('detects local URLs', () => {
    expect(isLocalDbUrl('postgresql://kick@localhost:5432/nexus_dev')).toBe(true)
    expect(isLocalDbUrl('postgres://u:p@127.0.0.1/db')).toBe(true)
    expect(isLocalDbUrl('postgres://u@[::1]:5432/db')).toBe(true)
    expect(isLocalDbUrl('postgresql:///nexus_dev?host=/tmp')).toBe(true)
    expect(isLocalDbUrl(SUPABASE_POOLER)).toBe(false)
    expect(isLocalDbUrl('not a url')).toBe(false)
  })
})

describe('TLS (resolveSsl) — libpq sslmode semantics', () => {
  const noFile = () => {
    throw new Error('no file expected')
  }

  it('local URLs default to no TLS; remote URLs default to TLS (never plaintext)', () => {
    expect(resolveSsl('postgresql://kick@localhost:5432/x', {}, noFile)).toBe(false)
    expect(resolveSsl(SUPABASE_POOLER, {}, noFile)).toEqual({ rejectUnauthorized: false })
  })

  it('sslmode=require encrypts without verification (node-pg alone would treat it as verify-full)', () => {
    expect(resolveSsl(SUPABASE_POOLER + '?sslmode=require', {}, noFile)).toEqual({ rejectUnauthorized: false })
    expect(resolveSsl(SUPABASE_POOLER + '?sslmode=prefer', {}, noFile)).toEqual({ rejectUnauthorized: false })
    expect(resolveSsl('postgresql://localhost/x?sslmode=prefer', {}, noFile)).toBe(false)
    expect(resolveSsl(SUPABASE_POOLER + '?sslmode=disable', {}, noFile)).toBe(false)
  })

  it('DATABASE_CA_CERT verifies the chain; verify-full also checks the host name', () => {
    const req = resolveSsl(SUPABASE_POOLER + '?sslmode=require', { DATABASE_CA_CERT: PEM }, noFile)
    expect(req).toMatchObject({ rejectUnauthorized: true, ca: PEM.replace(/\\n/g, '\n') })
    expect(typeof (req as { checkServerIdentity?: unknown }).checkServerIdentity).toBe('function')
    const full = resolveSsl(SUPABASE_DIRECT + '?sslmode=verify-full', { DATABASE_CA_CERT: PEM }, noFile)
    expect(full).toMatchObject({ rejectUnauthorized: true })
    expect(full).not.toHaveProperty('checkServerIdentity')
    expect(resolveSsl(SUPABASE_DIRECT + '?sslmode=verify-full', {}, noFile)).toEqual({ rejectUnauthorized: true })
  })

  it('reads sslrootcert=<file> when no DATABASE_CA_CERT is set', () => {
    const read = (p: string) => {
      expect(p).toBe('/etc/ssl/supabase.crt')
      return PEM
    }
    expect(
      resolveSsl(SUPABASE_DIRECT + '?sslmode=verify-ca&sslrootcert=/etc/ssl/supabase.crt', {}, read),
    ).toMatchObject({ rejectUnauthorized: true, ca: PEM })
  })

  it('accepts a PEM with escaped newlines and rejects a value that is not a certificate', () => {
    expect(readCaCert({ DATABASE_CA_CERT: PEM })).toBe(PEM.replace(/\\n/g, '\n'))
    expect(readCaCert({})).toBeUndefined()
    expect(() => readCaCert({ DATABASE_CA_CERT: 'hello' })).toThrow(/PEM/)
    expect(() => resolveSsl(SUPABASE_POOLER + '?sslmode=bogus', {}, noFile)).toThrow(/sslmode/)
  })

  it('strips TLS parameters from the connection string so node-pg cannot override them', () => {
    const out = stripSslParams(SUPABASE_POOLER + '?sslmode=require&sslrootcert=/x&application_name=nexus')
    expect(out).not.toMatch(/sslmode|sslrootcert/)
    expect(out).toMatch(/application_name=nexus/)
  })
})

describe('pool configuration (pgConnectionConfig)', () => {
  it('keeps serverless pools small and short-lived on remote hosts', () => {
    const c = pgConnectionConfig(SUPABASE_POOLER + '?sslmode=require', {})
    expect(c.max).toBe(3)
    expect(c.idleTimeoutMillis).toBeLessThanOrEqual(10_000)
    expect(c.connectionTimeoutMillis).toBeGreaterThan(0)
    expect(c.connectionString).not.toMatch(/sslmode/)
    expect(c.ssl).toEqual({ rejectUnauthorized: false })
  })

  it('NEXUS_PG_POOL_MAX overrides the size and must be a positive integer', () => {
    expect(pgConnectionConfig('postgresql://localhost/x', {}).max).toBe(10)
    expect(pgConnectionConfig(SUPABASE_POOLER, { NEXUS_PG_POOL_MAX: '8' }).max).toBe(8)
    expect(() => pgConnectionConfig(SUPABASE_POOLER, { NEXUS_PG_POOL_MAX: '0' })).toThrow(/positive integer/)
  })
})

describe('local env guard (scripts/_env.ts)', () => {
  it('treats every non-local URL as remote', () => {
    expect(isRemoteDbUrl(SUPABASE_POOLER)).toBe(true)
    expect(isRemoteDbUrl(SUPABASE_DIRECT)).toBe(true)
    expect(isRemoteDbUrl('postgresql://u@db.internal.example.com/db')).toBe(true)
    expect(isRemoteDbUrl('postgresql://kick@localhost:5432/nexus_dev')).toBe(false)
    expect(isRemoteDbUrl(undefined)).toBe(false)
  })

  it('refuses a remote DATABASE_URL, regional URL or MIGRATE_DATABASE_URL outside production', () => {
    expect(() => assertNoRemoteDb({ DATABASE_URL: SUPABASE_POOLER })).toThrow(/Refusing to run/)
    expect(() =>
      assertNoRemoteDb({ DATABASE_URL: 'postgresql://localhost/db', DATABASE_URL_EU: SUPABASE_POOLER }),
    ).toThrow(/DATABASE_URL_EU/)
    expect(() =>
      assertNoRemoteDb({ DATABASE_URL: 'postgresql://localhost/db', DATABASE_URL_CN: SUPABASE_POOLER }),
    ).toThrow(/DATABASE_URL_CN/)
    expect(() =>
      assertNoRemoteDb({ DATABASE_URL: 'postgresql://localhost/db', MIGRATE_DATABASE_URL: SUPABASE_DIRECT }),
    ).toThrow(/MIGRATE_DATABASE_URL/)
    expect(() => assertNoRemoteDb({ DATABASE_URL: SUPABASE_POOLER, NODE_ENV: 'development' })).toThrow()
  })

  it('never reads .env (production credentials) unless the shell already has NODE_ENV=production', () => {
    for (const NODE_ENV of [undefined, '', 'development', 'test', 'Production', 'prod']) {
      const files = envFilesFor({ NODE_ENV })
      expect(files).toEqual([LOCAL_ENV_FILE])
      expect(files).not.toContain(BASE_ENV_FILE)
    }
    expect(envFilesFor({ NODE_ENV: 'development', NEXUS_ALLOW_REMOTE_DB: '1' })).toEqual([LOCAL_ENV_FILE])
    expect(envFilesFor({ NODE_ENV: 'production' })).toEqual([LOCAL_ENV_FILE, BASE_ENV_FILE])
    expect(BASE_ENV_FILE.endsWith('/.env')).toBe(true)
  })

  it('allows local URLs, NODE_ENV=production, or an explicit NEXUS_ALLOW_REMOTE_DB=1', () => {
    expect(() => assertNoRemoteDb({ DATABASE_URL: 'postgresql://kick@localhost:5432/nexus_dev' })).not.toThrow()
    expect(() => assertNoRemoteDb({ DATABASE_URL: SUPABASE_POOLER, NODE_ENV: 'production' })).not.toThrow()
    expect(() => assertNoRemoteDb({ DATABASE_URL: SUPABASE_POOLER, NEXUS_ALLOW_REMOTE_DB: '1' })).not.toThrow()
    expect(() => assertNoRemoteDb({ DATABASE_URL: SUPABASE_POOLER, NEXUS_ALLOW_REMOTE_DB: 'true' })).toThrow()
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

  it('round-trips params and types (int8/numeric as string, jsonb as object, arrays)', async () => {
    const rows = (await sql`SELECT ${42}::int AS i, ${'9007199254740993'}::int8 AS big, ${'1.50'}::numeric AS num,
      ${{ a: [1, 2] }}::jsonb AS j, ${['x', 'y']}::text[] AS arr, ${null}::text AS nul`) as Array<
      Record<string, unknown>
    >
    expect(rows[0]).toEqual({
      i: 42,
      big: '9007199254740993',
      num: '1.50',
      j: { a: [1, 2] },
      arr: ['x', 'y'],
      nul: null,
    })
  })

  it('transaction is atomic: a failing statement rolls back earlier ones', async () => {
    await sql.query(`CREATE TABLE IF NOT EXISTS ${table} (id int PRIMARY KEY)`)
    await expect(
      sql.transaction((txn) => [
        txn.query(`INSERT INTO ${table} VALUES ($1)`, [1]),
        txn.query(`INSERT INTO ${table} VALUES ($1)`, [1]), // duplicate key → error
      ]),
    ).rejects.toThrow(/duplicate key/)
    const after = (await sql.query(`SELECT count(*)::int AS n FROM ${table}`)) as Array<{ n: number }>
    expect(after[0].n).toBe(0)

    const ok = (await sql.transaction((txn) => [
      txn.query(`INSERT INTO ${table} VALUES ($1) RETURNING id`, [1]),
      txn.query(`INSERT INTO ${table} VALUES ($1) RETURNING id`, [2]),
    ])) as Array<Array<{ id: number }>>
    expect(ok.map((r) => r[0].id)).toEqual([1, 2])
  })
})
