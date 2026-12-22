/** Permission catalogue queries (control-plane database). */
import type { Sql } from '../platform/db.js'

export interface PermissionRow {
  id: string
  resource: string
  action: string
  description: string | null
}

/** Every stored (tenant) permission, ordered by resource and action. */
export async function listPermissionCatalogue(sql: Sql): Promise<PermissionRow[]> {
  return (await sql`SELECT id, resource, action, description FROM permissions ORDER BY resource, action`) as PermissionRow[]
}
