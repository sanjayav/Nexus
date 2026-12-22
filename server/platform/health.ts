/** Database probe for /api/health: reachability, latency and the last applied migration. */
import { getDb } from './db.js'

export interface DbProbe {
  ok: boolean
  latencyMs?: number
  /** Coarse reason only; driver messages (hosts, users) never leave the server. */
  error?: 'DATABASE_URL not set' | 'Database unreachable'
  schemaVersion: string | null
}

export async function probeDatabase(): Promise<DbProbe> {
  const t0 = Date.now()
  try {
    const sql = getDb()
    await sql`SELECT 1 AS ping`
    const latencyMs = Date.now() - t0
    let schemaVersion: string | null = null
    try {
      const v = (await sql`SELECT max(version) AS v FROM schema_migrations`) as Array<{ v: string | null }>
      schemaVersion = v.at(0)?.v ?? null
    } catch {
      schemaVersion = null
    }
    return { ok: true, latencyMs, schemaVersion }
  } catch (err) {
    const unset = err instanceof Error && err.message.includes('DATABASE_URL')
    return { ok: false, error: unset ? 'DATABASE_URL not set' : 'Database unreachable', schemaVersion: null }
  }
}
