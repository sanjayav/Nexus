// Legacy data_value audit-trail helpers (api/blockchain). The data_value
// submit/review/approve/publish workflow and its permission predicates were
// retired with M8: values travel through question_assignments
// (api/_collection.ts, shared/workflow/assignmentFsm.ts).

import type { NeonQueryFunction } from '@neondatabase/serverless'

type Sql = NeonQueryFunction<false, false>

export type WorkflowRole = 'AUTO' | 'FM' | 'SO' | 'TL'
export type PlatformRole = 'admin' | 'team-lead' | 'analyst' | 'viewer' | 'auditor'

export interface UserContext {
  userId: string
  orgId: string
  platformRole: PlatformRole | null
}

/** Resolve a user's platform role slug. */
export async function getPlatformRole(sql: Sql, userId: string): Promise<PlatformRole | null> {
  const rows = await sql`
    SELECT r.slug
    FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = ${userId}
    ORDER BY CASE r.slug
      WHEN 'admin' THEN 1
      WHEN 'team-lead' THEN 2
      WHEN 'analyst' THEN 3
      WHEN 'auditor' THEN 4
      WHEN 'viewer' THEN 5
      ELSE 6
    END
    LIMIT 1
  ` as Array<{ slug: PlatformRole }>
  return rows.length > 0 ? rows[0].slug : null
}

/**
 * Append a hash-chained audit_event row.
 * Returns the new hash so callers can persist it to data_value.value_hash.
 */
export async function emitAuditEvent(
  sql: Sql,
  params: {
    dataValueId: string
    eventType: 'entered'|'submitted'|'reviewed'|'approved'|'rejected'|'published'|'assigned'|'overridden'
    actorUserId: string
    actorPlatformRole: PlatformRole | null
    actorWorkflowRole: WorkflowRole | null
    comment?: string
  },
): Promise<{ previousHash: string; newHash: string }> {
  const prev = await sql`
    SELECT new_hash FROM audit_event
    WHERE data_value_id = ${params.dataValueId}
    ORDER BY timestamp DESC
    LIMIT 1
  ` as Array<{ new_hash: string }>

  const previousHash = prev.length > 0 ? prev[0].new_hash : '0x' + '0'.repeat(64)

  // Simulated anchor hash — SRD §13.3 (no external chain write in PoC).
  const crypto = await import('crypto')
  const payload = `${params.dataValueId}|${params.eventType}|${params.actorUserId}|${Date.now()}`
  const newHash = '0x' + crypto.createHash('sha256').update(previousHash + payload).digest('hex')

  await sql`
    INSERT INTO audit_event
      (data_value_id, event_type, actor_user_id, actor_platform_role,
       actor_workflow_role, previous_hash, new_hash, comment)
    VALUES
      (${params.dataValueId}, ${params.eventType}, ${params.actorUserId},
       ${params.actorPlatformRole}, ${params.actorWorkflowRole},
       ${previousHash}, ${newHash}, ${params.comment || null})
  `

  return { previousHash, newHash }
}
