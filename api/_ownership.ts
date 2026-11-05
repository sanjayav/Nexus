/**
 * Foreign-key ownership checks for tenant writes.
 *
 * Writes always stamp `org_id = caller's org`, but a body can still carry ids
 * that point into ANOTHER tenant (parent entity, member user, assignee, period,
 * report …). Rows would then reference foreign objects, and joins/roll-ups by
 * those ids leak names across tenants. Every write that accepts such an id
 * calls `assertOwned` first; a foreign or unknown id is answered with 404 (we
 * don't reveal whether it exists elsewhere).
 */
import type { Sql } from './_db.js'

/** Tables whose rows carry an org column, and that column's name. */
const OWNER_COLUMN = {
  org_entities: 'org_id',
  users: 'org_id',
  reporting_periods: 'org_id',
  question_assignments: 'org_id',
  report_artifacts: 'org_id',
  assurance_requests: 'org_id',
  org_members: 'org_id',
  roles: 'org_id',
} as const

export type OwnedTable = keyof typeof OWNER_COLUMN

export class NotOwnedError extends Error {
  readonly table: OwnedTable
  constructor(table: OwnedTable) {
    super(`Unknown ${table} reference`)
    this.name = 'NotOwnedError'
    this.table = table
  }
}

/** Throws NotOwnedError unless every non-empty id belongs to orgId. */
export async function assertOwned(sql: Sql, orgId: string, table: OwnedTable, ids: Array<string | null | undefined>): Promise<void> {
  const wanted = [...new Set(ids.filter((x): x is string => typeof x === 'string' && x.length > 0))]
  if (wanted.length === 0) return
  if (!wanted.every(id => /^[0-9a-f-]{36}$/i.test(id))) throw new NotOwnedError(table)
  // Table/column names come from the constant map above, never from input.
  const rows = await sql.query(
    `SELECT count(*)::int AS n FROM ${table} WHERE id = ANY($1::uuid[]) AND ${OWNER_COLUMN[table]} = $2`,
    [wanted, orgId],
  ) as Array<{ n: number }>
  if ((rows[0]?.n ?? 0) !== wanted.length) throw new NotOwnedError(table)
}

/** Returns true when `ids` are all owned; writes a 404 and returns false otherwise. */
export async function ensureOwned(
  sql: Sql,
  res: { status: (c: number) => { json: (b: unknown) => unknown } },
  orgId: string,
  checks: Array<[OwnedTable, Array<string | null | undefined>]>,
): Promise<boolean> {
  try {
    for (const [table, ids] of checks) await assertOwned(sql, orgId, table, ids)
    return true
  } catch (e) {
    if (e instanceof NotOwnedError) {
      res.status(404).json({ error: `Unknown ${e.table.replace(/_/g, ' ')} reference`, code: 'not_found' })
      return false
    }
    throw e
  }
}

/** True when making `parentId` the parent of `entityId` would create a cycle. */
export async function wouldCreateCycle(sql: Sql, orgId: string, entityId: string, parentId: string): Promise<boolean> {
  if (entityId === parentId) return true
  const rows = await sql`
    WITH RECURSIVE up AS (
      SELECT id, parent_id FROM org_entities WHERE id = ${parentId} AND org_id = ${orgId}
      UNION ALL
      SELECT e.id, e.parent_id FROM org_entities e JOIN up ON e.id = up.parent_id WHERE e.org_id = ${orgId}
    )
    SELECT 1 FROM up WHERE id = ${entityId} LIMIT 1
  ` as unknown[]
  return rows.length > 0
}
