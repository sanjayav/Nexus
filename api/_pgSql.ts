/**
 * node-postgres adapter that mimics the subset of Neon's `NeonQueryFunction`
 * this codebase uses, so local development can run against a plain Postgres
 * (e.g. Homebrew Postgres on localhost) instead of a Neon HTTP endpoint.
 *
 * Supported surface (mirrors @neondatabase/serverless 1.x semantics):
 *   sql`SELECT ... ${v}`            tagged template → rows[]; values become $1..$n
 *   sql.query(text, params?, opts?) manually parameterised query → rows[]
 *   sql.unsafe(raw)                 trusted raw SQL spliced into a template
 *   sql.transaction(txn => [...])   atomic, non-interactive transaction
 *   sql.transaction([q1, q2])       same, with pre-built queries
 *   nested sql`` fragments          spliced into the outer template
 *   { arrayMode, fullResults }      per-query / per-transaction options
 *
 * Queries are lazy like Neon's: nothing is sent until the query is awaited
 * (or `.then` / `.catch` / `.finally` is called), which is what lets a query
 * be built outside and then executed inside `transaction()`.
 *
 * Value serialisation and result parsing are node-postgres defaults — the
 * same `prepareValue` / pg-types the Neon driver uses — so arrays, JSON
 * objects, Dates, Buffers, int8-as-string, numeric-as-string all behave as in
 * production.
 *
 * `pg` is imported lazily on first query, so the production (Neon) path never
 * loads it.
 */
import type { Pool, PoolClient, QueryResult } from 'pg'

const RAW = Symbol.for('nexus.pgSql.raw')

/** Raw SQL marker returned by `sql.unsafe()`. */
export interface UnsafeRaw { readonly [RAW]: string }

export interface CompiledQuery { text: string; params: unknown[] }

export interface QueryOpts { arrayMode?: boolean; fullResults?: boolean }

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
    for (let i = 0; i < strs.length; i++) {
      text += strs[i]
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
        text += '$' + params.length
      }
    }
  }
  walk(strings, values)
  return { text, params }
}

function shapeResult(result: QueryResult | QueryResult[], opts: QueryOpts): unknown {
  // pg returns an array of results for multi-statement text; Neon HTTP
  // rejects those outright, so take the last for leniency.
  const r = Array.isArray(result) ? result[result.length - 1] : result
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

/** A lazy, thenable query — the pg counterpart of Neon's NeonQueryPromise. */
export class PgQuery<T = Record<string, unknown>[]> implements PromiseLike<T> {
  private promise?: Promise<T>
  constructor(
    private readonly runner: Runner,
    readonly compiled: CompiledQuery,
    readonly opts: QueryOpts = {},
    readonly template?: { strings: ReadonlyArray<string>; values: readonly unknown[] },
  ) {}

  /** True once the query has been sent (awaited / then'd). */
  get started(): boolean { return this.promise !== undefined }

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

  get [Symbol.toStringTag]() { return 'PgQuery' }
}

export interface PgSql {
  <T = Record<string, unknown>[]>(strings: TemplateStringsArray, ...values: unknown[]): PgQuery<T>
  query<T = Record<string, unknown>[]>(text: string, params?: unknown[], opts?: QueryOpts): PgQuery<T>
  unsafe(raw: string): UnsafeRaw
  transaction(
    queriesOrFn: PgQuery<unknown>[] | ((txn: PgSql) => PgQuery<unknown>[]),
    opts?: TransactionOpts,
  ): Promise<unknown[]>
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

function buildTag(runner: Runner): Pick<PgSql, 'query' | 'unsafe'> & ((strings: TemplateStringsArray, ...values: unknown[]) => PgQuery) {
  const tag = ((strings: TemplateStringsArray, ...values: unknown[]) => {
    if (!Array.isArray(strings) || !('raw' in strings)) {
      // Same guard as Neon 1.x: calling sql('...') as a plain function is an injection hazard.
      throw new Error('pgSql: sql must be called as a tagged template (sql`...`); use sql.query(text, params) for parameterised strings')
    }
    return new PgQuery(runner, compileTemplate(strings, values), {}, { strings, values })
  }) as Pick<PgSql, 'query' | 'unsafe'> & ((strings: TemplateStringsArray, ...values: unknown[]) => PgQuery)
  tag.query = (text: string, params: unknown[] = [], opts: QueryOpts = {}) =>
    new PgQuery(runner, { text, params }, opts) as PgQuery<never>
  tag.unsafe = (raw: string) => ({ [RAW]: raw }) as UnsafeRaw
  return tag
}

/**
 * Build a Neon-compatible `sql` function backed by a pg Pool.
 * @param url        Postgres connection string
 * @param poolFactory test seam — defaults to a lazily-imported pg.Pool
 */
export function createPgSql(url: string, poolFactory?: () => Promise<PoolLike> | PoolLike): PgSql {
  let poolPromise: Promise<PoolLike> | undefined
  const getPool = (): Promise<PoolLike> => {
    if (!poolPromise) {
      poolPromise = Promise.resolve(poolFactory ? poolFactory() : defaultPool(url))
    }
    return poolPromise
  }

  const run: Runner = async (q, opts) => {
    const pool = await getPool()
    const result = await pool.query({ text: q.text, values: q.params, ...(opts.arrayMode ? { rowMode: 'array' as const } : {}) })
    return shapeResult(result, opts)
  }

  const sql = buildTag(run) as PgSql

  sql.transaction = async (queriesOrFn, txOpts = {}) => {
    // Inside the callback, queries are only collected; they run on one client.
    const collect: Runner = () => Promise.reject(new Error('pgSql: transaction queries must be returned from the callback, not awaited inside it'))
    const queries = typeof queriesOrFn === 'function'
      ? queriesOrFn(buildTag(collect) as PgSql)
      : queriesOrFn
    if (!Array.isArray(queries)) throw new Error('pgSql: transaction() callback must return an array of queries')
    for (const q of queries) {
      if (!(q instanceof PgQuery)) throw new Error('pgSql: transaction() items must be sql`` / sql.query() queries')
      if (q.started) throw new Error('pgSql: a query passed to transaction() was already executed outside it')
    }
    const pool = await getPool()
    const client = await pool.connect()
    const results: unknown[] = []
    try {
      await client.query(beginStatement(txOpts))
      for (const q of queries) {
        const opts = { ...txOpts, ...q.opts }
        const r = await client.query({ text: q.compiled.text, values: q.compiled.params, ...(opts.arrayMode ? { rowMode: 'array' as const } : {}) } as never)
        results.push(shapeResult(r as QueryResult, opts))
      }
      await client.query('COMMIT')
      return results
    } catch (err) {
      try { await client.query('ROLLBACK') } catch { /* connection already broken */ }
      throw err
    } finally {
      client.release()
    }
  }

  sql.end = async () => {
    if (!poolPromise) return
    const pool = await poolPromise as PoolLike & { end?: () => Promise<void> }
    poolPromise = undefined
    await pool.end?.()
  }

  return sql
}

async function defaultPool(url: string): Promise<PoolLike> {
  const { default: pg } = await import('pg')
  const pool: Pool = new pg.Pool({
    connectionString: url,
    max: Number(process.env.NEXUS_PG_POOL_MAX || 10),
    // Let one-shot scripts exit naturally once their queries finish (Neon
    // HTTP has no sockets to hold the event loop open; keep parity).
    allowExitOnIdle: true,
  })
  pool.on('error', err => {
    // eslint-disable-next-line no-console
    console.error('[pgSql] idle client error:', err.message)
  })
  return pool as unknown as PoolLike
}

/** True for URLs that point at a Postgres on this machine. */
export function isLocalDbUrl(url: string): boolean {
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^\[|\]$/g, '')
    if (host === '' ) return true // unix socket, e.g. postgresql:///nexus_dev?host=/tmp
    return host === 'localhost' || host === '127.0.0.1' || host === '::1'
  } catch {
    return false
  }
}

/** Driver selection: NEXUS_DB_DRIVER=pg|neon wins; otherwise local hosts use pg. */
export function shouldUsePg(url: string, env: Record<string, string | undefined> = process.env): boolean {
  const forced = env.NEXUS_DB_DRIVER?.toLowerCase()
  if (forced === 'pg') return true
  if (forced === 'neon') return false
  return isLocalDbUrl(url)
}
