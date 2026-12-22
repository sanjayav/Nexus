/**
 * Shared pieces of the real-Postgres suites (src/test/node/*.integration.test.ts).
 *
 * Each suite creates a throwaway database `nexus_it_<suite>_<random>` from
 * NEXUS_TEST_PG_URL, migrates and seeds it, and drops it afterwards.
 *
 * Without NEXUS_TEST_PG_URL the suites are skipped locally, but on CI
 * (CI=true) they FAIL: a green CI run must have exercised the database.
 */
import { describe, it, vi } from 'vitest'
import type { VercelRequest, VercelResponse } from '@vercel/node'

export const PG_ADMIN_URL = process.env.NEXUS_TEST_PG_URL

type SuiteFn = (name: string, body: () => void) => void

/** `describe` when a test database is configured; skipped locally, failing on CI otherwise. */
export const pgDescribe: SuiteFn = PG_ADMIN_URL
  ? describe
  : process.env.CI
    ? (name: string) => {
        describe(name, () => {
          it('needs NEXUS_TEST_PG_URL on CI', () => {
            throw new Error(
              'NEXUS_TEST_PG_URL is not set: the Postgres integration suites must run on CI (README §11).',
            )
          })
        })
      }
    : describe.skip

export type Query = (text: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>

/**
 * The demo seed makes the Nexus Demo Workspace the read-only public demo
 * (migration 0506). Suites that use it as an ordinary, writable tenant call
 * this right after seeding; public-demo.integration.test.ts keeps the flag.
 */
export async function demoAsOrdinaryTenant(sql: (s: TemplateStringsArray) => Promise<unknown>): Promise<void> {
  await sql`UPDATE organisations SET is_public_demo = false WHERE is_public_demo`
}

export interface TestDb {
  name: string
  q: Query
  close(): Promise<void>
}

/**
 * Create, migrate and seed a throwaway database and point DATABASE_URL at it.
 * Sets the test secrets (JWT_SECRET, MFA_ENC_KEY) and clears proxy / SMS /
 * regional overrides so every suite starts from the same environment.
 *
 * The demo seed makes the Nexus Demo Workspace the read-only public demo
 * (migration 0506). Suites that use it as an ordinary writable tenant get it
 * writable unless they pass `publicDemo: true` (public-demo.integration.test.ts).
 */
export async function createTestDb(prefix: string, opts: { cn?: boolean; publicDemo?: boolean } = {}): Promise<TestDb> {
  if (!PG_ADMIN_URL) throw new Error('NEXUS_TEST_PG_URL is not set')
  const pg = (await import('pg')).default
  const name = `nexus_it_${prefix}_${Math.random().toString(36).slice(2, 10)}`
  const admin = new pg.Client({ connectionString: PG_ADMIN_URL })
  await admin.connect()
  await admin.query(`CREATE DATABASE ${name}`)
  await admin.end()
  const u = new URL(PG_ADMIN_URL)
  u.pathname = `/${name}`
  process.env.DATABASE_URL = u.toString()
  process.env.JWT_SECRET = 'integration-test-secret-'.padEnd(64, 'x')
  process.env.MFA_ENC_KEY = 'integration-test-mfa-key-'.padEnd(64, 'y')
  delete process.env.NEXUS_TRUSTED_PROXY
  delete process.env.VERCEL
  delete process.env.SMS_PROVIDER
  delete process.env.DATABASE_URL_CN
  delete process.env.PRIMARY_DATA_REGION
  delete process.env.SIGNUP_REGION

  const { migrate } = await import('../../../db/migrate')
  await migrate(process.env.DATABASE_URL)
  const { getDb } = await import('../../../server/platform/db')
  const sql = getDb()
  const { seedReference } = await import('../../../db/seeds/reference/index')
  const { seedDemo } = await import('../../../db/seeds/demo/index')
  // The seeders report progress on stdout; keep test output readable.
  const quiet = vi.spyOn(console, 'log').mockImplementation(() => undefined)
  try {
    await seedReference(sql)
    await seedDemo(sql, { cn: opts.cn ?? false })
    if (!opts.publicDemo) await demoAsOrdinaryTenant(sql)
  } finally {
    quiet.mockRestore()
  }
  const raw = sql as unknown as {
    query: (t: string, p: unknown[]) => Promise<Array<Record<string, unknown>>>
    end?: () => Promise<void>
  }
  return {
    name,
    q: (text, params = []) => raw.query(text, params),
    close: async () => {
      await raw.end?.()
      const a = new pg.Client({ connectionString: PG_ADMIN_URL })
      await a.connect()
      await a.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
      await a.end()
    },
  }
}

export interface TestResponse {
  statusCode: number
  body: Record<string, unknown>
  headers: Record<string, string>
}

export interface CallInit {
  method?: string
  bearer?: string
  query?: Record<string, string>
  body?: unknown
  ip?: string
  lang?: string
  /** Request URL (path + query); the read-only allow-lists match on its path. Default '/'. */
  url?: string
  /** Extra request headers (e.g. cookie). */
  headers?: Record<string, string>
}

type Handler = (req: VercelRequest, res: VercelResponse) => unknown

/** Invoke a route module's default export with a minimal request / response pair. */
export async function invoke(handler: Handler, init: CallInit = {}): Promise<TestResponse> {
  const headers: Record<string, string> = { ...(init.headers ?? {}) }
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`
  if (init.lang) headers['accept-language'] = init.lang
  const req = {
    method: init.method ?? 'GET',
    url: init.url ?? '/',
    query: init.query ?? {},
    body: init.body,
    headers,
    socket: { remoteAddress: init.ip ?? '10.0.0.1' },
  }
  const r = {
    statusCode: 200,
    body: {} as Record<string, unknown>,
    headers: {} as Record<string, string>,
    status(c: number) {
      r.statusCode = c
      return r
    },
    json(b: Record<string, unknown>) {
      r.body = b
      return r
    },
    send(b: Record<string, unknown>) {
      r.body = b
      return r
    },
    end() {
      return r
    },
    setHeader(k: string, v: string) {
      r.headers[k.toLowerCase()] = v
      return r
    },
    getHeader(k: string) {
      return r.headers[k.toLowerCase()]
    },
  }
  await handler(req as unknown as VercelRequest, r as unknown as VercelResponse)
  return { statusCode: r.statusCode, body: r.body, headers: r.headers }
}
