/**
 * The database driver: node-postgres behind a tagged-template `sql` client.
 *
 * Production runs on Vercel serverless functions against Supabase Postgres
 * through the Supavisor TRANSACTION pooler (port 6543). That pooler hands each
 * transaction a possibly different server connection, so this driver is built
 * to carry no session state between statements:
 *   - every statement is a single round trip (`pool.query`), unnamed — node-pg
 *     only creates a named prepared statement when given a `name`, which this
 *     module never passes;
 *   - multi-statement work goes through `sql.transaction()`, which checks out ONE
 *     client and runs BEGIN … COMMIT on it (the pooler pins the server
 *     connection for exactly that transaction);
 *   - no SET / LISTEN / advisory locks / temp tables on request paths
 *     (db/migrate.ts takes an advisory lock, and therefore uses the direct /
 *     session connection, MIGRATE_DATABASE_URL).
 *
 * Surface:
 *   sql`SELECT ... ${v}`            tagged template → rows[]; values become $1..$n
 *   sql.query(text, params?, opts?) manually parameterised query → rows[]
 *   sql.unsafe(raw)                 trusted raw SQL spliced into a template
 *   sql.transaction(txn => [...])   atomic, non-interactive transaction
 *   sql.transaction([q1, q2])       same, with pre-built queries
 *   nested sql`` fragments          spliced into the outer template
 *   { arrayMode, fullResults }      per-query / per-transaction options
 *
 * Queries are lazy: nothing is sent until the query is awaited (or `.then` /
 * `.catch` / `.finally` is called), which is what lets a query be built outside
 * and then executed inside `transaction()`.
 *
 * Value serialisation and result parsing are node-postgres defaults (int8 and
 * numeric arrive as strings, json/jsonb as objects, bytea as Buffer), except
 * DATE, which arrives as its 'YYYY-MM-DD' text in every server time zone.
 *
 * TLS (pgConnectionConfig): `sslmode` in the URL is honoured with libpq
 * semantics (node-pg would otherwise treat `require` as `verify-full`), and
 * DATABASE_CA_CERT (PEM) enables certificate verification.
 */
import { readFileSync } from 'node:fs'
import type { CustomTypesConfig, Pool, PoolClient, QueryResult } from 'pg'

const RAW = Symbol.for('nexus.pgSql.raw')

/** Raw SQL marker returned by `sql.unsafe()`. */
export interface UnsafeRaw {
  readonly [RAW]: string
}

export interface CompiledQuery {
  text: string
  params: unknown[]
}

export interface QueryOpts {
  arrayMode?: boolean
  fullResults?: boolean
}

export interface TransactionOpts extends QueryOpts {
  isolationLevel?: 'ReadUncommitted' | 'ReadCommitted' | 'RepeatableRead' | 'Serializable'
  readOnly?: boolean
  deferrable?: boolean
}

/** Minimal pool surface we need — lets tests inject a fake. */
export interface PoolLike {
  query(config: { text: string; values: unknown[]; rowMode?: 'array' }): Promise<QueryResult | QueryResult[]>
  connect(): Promise<Pick<PoolClient, 'query' | 'release'>>
}

function isRaw(v: unknown): v is UnsafeRaw {
  return typeof v === 'object' && v !== null && RAW in v
}

/**
 * Translate a tagged template into `$1..$n` text + params. Nested PgQuery
 * fragments (built from templates) are spliced in and renumbered; unsafe raw
 * values are inlined verbatim; everything else becomes a bound parameter.
 */
export function compileTemplate(strings: ReadonlyArray<string>, values: readonly unknown[]): CompiledQuery {
  const params: unknown[] = []
  let text = ''
  const walk = (strs: ReadonlyArray<string>, vals: readonly unknown[]) => {
    for (const [i, str] of strs.entries()) {
      text += str
      if (i >= vals.length) continue
      const v = vals[i]
      if (isRaw(v)) {
        text += v[RAW]
      } else if (v instanceof PgQuery) {
        if (!v.template) {
          throw new Error('pgSql: only sql`` template fragments can be nested; sql.query() results cannot')
        }
        walk(v.template.strings, v.template.values)
      } else {
        params.push(v)
        text += `$${params.length}`
      }
    }
  }
  walk(strings, values)
  return { text, params }
}

function shapeResult(result: QueryResult | QueryResult[], opts: QueryOpts): unknown {
  // pg returns an array of results for multi-statement text; take the last.
  const r = Array.isArray(result) ? result.at(-1) : result
  if (!r) throw new Error('pgSql: the query returned no result set')
  if (opts.fullResults) {
    return {
      rows: r.rows,
      fields: r.fields,
      rowCount: r.rowCount,
      command: r.command,
      rowAsArray: !!opts.arrayMode,
    }
  }
  return r.rows
}

type Runner = (q: CompiledQuery, opts: QueryOpts) => Promise<unknown>

/** A lazy, thenable query: sent on first await / then / catch / finally, at most once. */
export class PgQuery<T = Record<string, unknown>[]> implements PromiseLike<T> {
  private promise?: Promise<T>
  constructor(
    private readonly runner: Runner,
    readonly compiled: CompiledQuery,
    readonly opts: QueryOpts = {},
    readonly template?: { strings: ReadonlyArray<string>; values: readonly unknown[] },
  ) {}

  /** True once the query has been sent (awaited / then'd). */
  get started(): boolean {
    return this.promise !== undefined
  }

  execute(): Promise<T> {
    if (!this.promise) this.promise = this.runner(this.compiled, this.opts) as Promise<T>
    return this.promise
  }

  then<R1 = T, R2 = never>(
    onFulfilled?: ((value: T) => R1 | PromiseLike<R1>) | null,
    onRejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null,
  ): Promise<R1 | R2> {
    return this.execute().then(onFulfilled, onRejected)
  }

  catch<R = never>(onRejected?: ((reason: unknown) => R | PromiseLike<R>) | null): Promise<T | R> {
    return this.execute().catch(onRejected)
  }

  finally(onFinally?: (() => void) | null): Promise<T> {
    return this.execute().finally(onFinally)
  }

  get [Symbol.toStringTag]() {
    return 'PgQuery'
  }
}

/** A result row. Columns are untyped at the driver; callers cast to their row shape. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>

/**
 * The first row of a result that is guaranteed to have one by construction:
 * `INSERT … RETURNING`, an `UPDATE … RETURNING` whose row is known to exist,
 * an aggregate without GROUP BY. Throws when that invariant breaks instead of
 * letting `undefined` flow on. Not for lookups that may legitimately miss:
 * check `rows[0]` and answer with a 404 / AppError there.
 */
export function firstRow<T>(rows: readonly T[], what: string): T {
  const row = rows[0]
  if (row === undefined) throw new Error(`pgSql: expected a row from ${what}, got none`)
  return row
}

/** The query function handed to a `transaction()` callback: builds queries, never runs them. */
export interface SqlInTransaction {
  (strings: TemplateStringsArray, ...values: unknown[]): PgQuery<Row[]>
  query(text: string, params?: unknown[], opts?: QueryOpts): PgQuery<Row[]>
  unsafe(raw: string): UnsafeRaw
}

export interface PgSql extends SqlInTransaction {
  transaction(
    queriesOrFn: PgQuery<unknown>[] | ((txn: SqlInTransaction) => PgQuery<unknown>[]),
    opts?: TransactionOpts,
  ): Promise<Row[][]>
  /** Close the underlying pool (scripts / tests). */
  end(): Promise<void>
}

function beginStatement(opts: TransactionOpts): string {
  const parts = ['BEGIN']
  if (opts.isolationLevel) {
    const level = opts.isolationLevel.replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase()
    parts.push('ISOLATION LEVEL ' + level)
  }
  if (opts.readOnly) parts.push('READ ONLY')
  if (opts.deferrable) parts.push('DEFERRABLE')
  return parts.join(' ')
}

/** node-pg query config. Never carries `name`: named prepared statements break the transaction pooler. */
function queryConfig(q: CompiledQuery, opts: QueryOpts): { text: string; values: unknown[]; rowMode?: 'array' } {
  return { text: q.text, values: q.params, ...(opts.arrayMode ? { rowMode: 'array' as const } : {}) }
}

function buildTag(runner: Runner): SqlInTransaction {
  const tag = ((strings: TemplateStringsArray, ...values: unknown[]) => {
    if (!Array.isArray(strings) || !('raw' in strings)) {
      // Calling sql('...') as a plain function would be an injection hazard.
      throw new Error(
        'pgSql: sql must be called as a tagged template (sql`...`); use sql.query(text, params) for parameterised strings',
      )
    }
    return new PgQuery<Row[]>(runner, compileTemplate(strings, values), {}, { strings, values })
  }) as SqlInTransaction
  tag.query = (text: string, params: unknown[] = [], opts: QueryOpts = {}) =>
    new PgQuery<Row[]>(runner, { text, params }, opts)
  tag.unsafe = (raw: string): UnsafeRaw => ({ [RAW]: raw })
  return tag
}

/**
 * Build the `sql` client backed by a pg Pool.
 * @param url        Postgres connection string
 * @param poolFactory test seam — defaults to a lazily-imported pg.Pool
 */
export function createPgSql(url: string, poolFactory?: () => Promise<PoolLike> | PoolLike): PgSql {
  let poolPromise: Promise<PoolLike> | undefined
  const getPool = (): Promise<PoolLike> => {
    if (!poolPromise) {
      poolPromise = Promise.resolve(poolFactory ? poolFactory() : defaultPool(url))
      // A failed pool construction (bad URL, unreadable CA) must not be cached forever.
      poolPromise.catch(() => {
        poolPromise = undefined
      })
    }
    return poolPromise
  }

  const run: Runner = async (q, opts) => {
    const pool = await getPool()
    const result = await pool.query(queryConfig(q, opts))
    return shapeResult(result, opts)
  }

  const sql = buildTag(run) as PgSql

  sql.transaction = async (queriesOrFn, txOpts = {}) => {
    // Inside the callback, queries are only collected; they run on one client.
    const collect: Runner = () =>
      Promise.reject(new Error('pgSql: transaction queries must be returned from the callback, not awaited inside it'))
    const queries = typeof queriesOrFn === 'function' ? queriesOrFn(buildTag(collect)) : queriesOrFn
    if (!Array.isArray(queries)) throw new Error('pgSql: transaction() callback must return an array of queries')
    for (const q of queries) {
      if (!(q instanceof PgQuery)) throw new Error('pgSql: transaction() items must be sql`` / sql.query() queries')
      if (q.started) throw new Error('pgSql: a query passed to transaction() was already executed outside it')
    }
    const pool = await getPool()
    const client = await pool.connect()
    const results: Row[][] = []
    // A client whose ROLLBACK failed is in an unknown state: destroy it rather
    // than hand a half-open transaction to the next request.
    let broken: Error | undefined
    try {
      await client.query(beginStatement(txOpts))
      for (const q of queries) {
        const opts = { ...txOpts, ...q.opts }
        const r: QueryResult = await client.query(queryConfig(q.compiled, opts))
        results.push(shapeResult(r, opts) as Row[])
      }
      await client.query('COMMIT')
      return results
    } catch (err) {
      try {
        await client.query('ROLLBACK')
      } catch (e) {
        broken = e instanceof Error ? e : new Error(String(e))
      }
      throw err
    } finally {
      client.release(broken)
    }
  }

  sql.end = async () => {
    if (!poolPromise) return
    const pool = (await poolPromise) as PoolLike & { end?: () => Promise<void> }
    poolPromise = undefined
    await pool.end?.()
  }

  return sql
}

// ─── Connection configuration ──────────────────────────────────────────────

/** URL parameters that carry TLS settings; they are resolved here, never by node-pg's parser. */
const SSL_URL_PARAMS = [
  'sslmode',
  'sslrootcert',
  'sslcert',
  'sslkey',
  'sslpassword',
  'sslnegotiation',
  'uselibpqcompat',
] as const

export type SslMode = 'disable' | 'allow' | 'prefer' | 'require' | 'verify-ca' | 'verify-full'
const SSL_MODES: ReadonlySet<string> = new Set(['disable', 'allow', 'prefer', 'require', 'verify-ca', 'verify-full'])

export type PgSslConfig = false | { rejectUnauthorized: boolean; ca?: string; checkServerIdentity?: () => undefined }

/** DATABASE_CA_CERT as PEM. Accepts real newlines or `\n` escapes (single-line env values). */
export function readCaCert(env: Record<string, string | undefined> = process.env): string | undefined {
  const raw = env.DATABASE_CA_CERT?.trim()
  if (!raw) return undefined
  const pem = raw.includes('\\n') ? raw.replace(/\\n/g, '\n') : raw
  if (!/-----BEGIN CERTIFICATE-----/.test(pem)) {
    throw new Error('DATABASE_CA_CERT is set but is not a PEM certificate (expected -----BEGIN CERTIFICATE-----).')
  }
  return pem
}

/**
 * TLS settings for a connection string, with libpq meanings:
 *   disable                no TLS
 *   allow / prefer         TLS for remote hosts (no verification), none for local
 *   require                TLS, certificate not verified — unless a CA is given,
 *                          which upgrades it to verify-ca (as libpq does)
 *   verify-ca              TLS, chain verified against the CA, host name not checked
 *   verify-full            TLS, chain and host name verified
 * No sslmode: local hosts → disable; remote hosts → require (never plaintext).
 * The CA comes from DATABASE_CA_CERT (PEM), else `sslrootcert=<file>` in the URL.
 */
export function resolveSsl(
  url: string,
  env: Record<string, string | undefined> = process.env,
  readFile: (path: string) => string = readFileUtf8,
): PgSslConfig {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    throw new Error('Database URL is not a valid postgres:// connection string.')
  }
  const local = isLocalDbUrl(url)
  const given = u.searchParams.get('sslmode')
  if (given && !SSL_MODES.has(given)) throw new Error(`Unsupported sslmode=${given} in the database URL.`)
  let mode = (given ?? (local ? 'disable' : 'require')) as SslMode
  if (mode === 'disable') return false
  if (mode === 'allow' || mode === 'prefer') {
    if (local) return false
    mode = 'require'
  }
  const rootCertPath = u.searchParams.get('sslrootcert')
  const ca = readCaCert(env) ?? (rootCertPath && rootCertPath !== 'system' ? readFile(rootCertPath) : undefined)
  if (mode === 'require' && !ca) return { rejectUnauthorized: false }
  if (mode === 'verify-full') return ca ? { rejectUnauthorized: true, ca } : { rejectUnauthorized: true }
  // verify-ca, or require with a CA: verify the chain, skip the host-name check.
  return { rejectUnauthorized: true, ...(ca ? { ca } : {}), checkServerIdentity: () => undefined }
}

function readFileUtf8(path: string): string {
  return readFileSync(path, 'utf8')
}

/** The connection string without TLS parameters (they are applied through `ssl`). */
export function stripSslParams(url: string): string {
  const u = new URL(url)
  for (const k of SSL_URL_PARAMS) u.searchParams.delete(k)
  return u.toString()
}

export interface PgConnectionConfig {
  connectionString: string
  ssl: PgSslConfig
  max: number
  idleTimeoutMillis: number
  connectionTimeoutMillis: number
  allowExitOnIdle: boolean
  keepAlive: boolean
}

/**
 * Pool settings. Remote (serverless) defaults keep each function instance
 * small: a few connections, released quickly when idle, and a bounded connect
 * wait so a saturated pooler fails fast instead of hanging the request.
 * NEXUS_PG_POOL_MAX overrides the size.
 */
export function pgConnectionConfig(
  url: string,
  env: Record<string, string | undefined> = process.env,
): PgConnectionConfig {
  const local = isLocalDbUrl(url)
  const max = Number(env.NEXUS_PG_POOL_MAX || (local ? 10 : 3))
  if (!Number.isInteger(max) || max < 1) throw new Error('NEXUS_PG_POOL_MAX must be a positive integer.')
  return {
    connectionString: stripSslParams(url),
    ssl: resolveSsl(url, env),
    max,
    idleTimeoutMillis: local ? 30_000 : 5_000,
    connectionTimeoutMillis: 10_000,
    // One-shot scripts exit as soon as their queries finish.
    allowExitOnIdle: true,
    keepAlive: true,
  }
}

/** Postgres type OIDs whose text form is kept as is (see dateTypeParser). */
export const DATE_OID = 1082
export const DATE_ARRAY_OID = 1182

/**
 * Type parsers: node-postgres defaults, except DATE. A DATE is a calendar day
 * with no time zone; node-postgres would turn it into a JS Date at LOCAL
 * midnight, which serialises (toISOString / JSON) as the previous day on any
 * server east of UTC (Asia/Singapore, Asia/Shanghai). DATE and DATE[] values
 * therefore arrive as their 'YYYY-MM-DD' text, unchanged, whatever TZ the
 * process runs in. TIMESTAMPTZ keeps the default (an absolute instant).
 */
export function dateTypeParser(fallback: (oid: number, format?: 'text' | 'binary') => unknown) {
  return (oid: number, format?: 'text' | 'binary'): unknown => {
    if (oid === DATE_OID) return (v: string) => v
    if (oid === DATE_ARRAY_OID)
      return (v: string) =>
        v === '{}'
          ? []
          : v
              .replace(/^\{|\}$/g, '')
              .split(',')
              .map((x) => x.replace(/^"|"$/g, ''))
              .map((x) => (x === 'NULL' ? null : x))
    return fallback(oid, format)
  }
}

async function defaultPool(url: string): Promise<PoolLike> {
  const { default: pg } = await import('pg')
  const types: CustomTypesConfig = {
    getTypeParser: dateTypeParser(
      pg.types.getTypeParser.bind(pg.types) as (oid: number, format?: 'text' | 'binary') => unknown,
    ) as CustomTypesConfig['getTypeParser'],
  }
  const pool: Pool = new pg.Pool({ ...pgConnectionConfig(url), types })
  pool.on('error', (err) => {
    // An idle client lost its connection (pooler restart, network). The pool
    // drops it; the next query opens a fresh one.
    console.error('[pgSql] idle client error:', err.message)
  })
  return pool
}

/** True for URLs that point at a Postgres on this machine. */
export function isLocalDbUrl(url: string): boolean {
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^\[|\]$/g, '')
    if (host === '') return true // unix socket, e.g. postgresql:///nexus_dev?host=/tmp
    return host === 'localhost' || host === '127.0.0.1' || host === '::1'
  } catch {
    return false
  }
}
