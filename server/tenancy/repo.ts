/**
 * Tenancy queries (control-plane database): Nexus support-access grants as
 * the tenant decides them (/api/support-access) and full-platform upgrade
 * requests as operators handle them (/api/platform/upgrade-requests).
 * Typed rows only; no request objects — audit inserts are built by the caller
 * (server/tenancy/operator.ts) and passed in to join the same transaction.
 */
import type { Sql } from '../platform/db.js'
import type { PgQuery } from '../platform/pgSql.js'

type AuditQuery = PgQuery<unknown>

// ── Support access (/api/support-access) ────────────────────────────────────

export interface SupportGrantRow {
  id: string
  operator_email: string
  reason: string | null
  duration_minutes: number
  status: string
  requested_at: string
  decided_at: string | null
  expires_at: string | null
  decided_by_name?: string | null
}

/** The organisation's 50 most recent support-access requests. */
export async function listSupportGrants(sql: Sql, orgId: string): Promise<SupportGrantRow[]> {
  return (await sql`
    SELECT g.id, g.operator_email, g.reason, g.duration_minutes, g.status, g.requested_at, g.decided_at, g.expires_at,
           u.name AS decided_by_name
    FROM support_access_grants g LEFT JOIN users u ON u.id = g.decided_by
    WHERE g.org_id = ${orgId}
    ORDER BY g.requested_at DESC LIMIT 50
  `) as SupportGrantRow[]
}

export interface SupportGrantState {
  id: string
  status: string
  duration_minutes: number
  operator_user_id: string | null
  operator_email: string
  expires_at: string | null
}

export async function findSupportGrant(sql: Sql, orgId: string, id: string): Promise<SupportGrantState | undefined> {
  const rows = (await sql`
    SELECT id, status, duration_minutes, operator_user_id, operator_email, expires_at
    FROM support_access_grants WHERE id = ${id} AND org_id = ${orgId}
  `) as SupportGrantState[]
  return rows.at(0)
}

/**
 * Approve (access for the requested minutes from now) or deny a pending
 * request, with the audit inserts, in one transaction. A request that is no
 * longer pending is left unchanged.
 */
export async function decideSupportGrant(
  sql: Sql,
  id: string,
  decision: 'approve' | 'deny',
  decidedBy: string,
  audit: AuditQuery[],
): Promise<void> {
  await sql.transaction([
    decision === 'approve'
      ? sql`UPDATE support_access_grants SET status = 'approved', decided_by = ${decidedBy}, decided_at = now(),
              expires_at = now() + make_interval(mins => duration_minutes)
            WHERE id = ${id} AND status = 'pending'`
      : sql`UPDATE support_access_grants SET status = 'denied', decided_by = ${decidedBy}, decided_at = now()
            WHERE id = ${id} AND status = 'pending'`,
    ...audit,
  ])
}

/** End an approved grant now, with the audit inserts, in one transaction. */
export async function revokeSupportGrant(sql: Sql, id: string, audit: AuditQuery[]): Promise<void> {
  await sql.transaction([
    sql`UPDATE support_access_grants SET status = 'revoked', expires_at = LEAST(expires_at, now()) WHERE id = ${id} AND status = 'approved'`,
    ...audit,
  ])
}

export async function loadSupportGrant(sql: Sql, id: string): Promise<SupportGrantRow | undefined> {
  const rows = (await sql`
    SELECT id, operator_email, reason, duration_minutes, status, requested_at, decided_at, expires_at
    FROM support_access_grants WHERE id = ${id}
  `) as SupportGrantRow[]
  return rows.at(0)
}

// ── Full-platform upgrade requests (/api/platform/upgrade-requests) ─────────

export interface UpgradeRequestDbRow {
  id: string
  org_id: string
  seats: number | null
  message: string | null
  contact_phone: string | null
  status: string
  notes: string | null
  handled_at: string | Date | null
  created_at: string | Date
  org_name: string
  org_name_zh: string | null
  org_slug: string
  org_status: string
  plan: string
  seat_limit: number | null
  signup_source: string | null
  trial_started_at: string | Date | null
  trial_ends_at: string | Date | null
  market: string | null
  req_id: string | null
  req_name: string | null
  req_email: string | null
  op_id: string | null
  op_email: string | null
}

/** Requests (optionally one id / one status) with org, requester and handler; open first, newest first, at most 500. */
export async function listUpgradeRequests(
  sql: Sql,
  f: { id?: string | null; status?: string | null },
): Promise<UpgradeRequestDbRow[]> {
  return (await sql`
    SELECT r.id, r.org_id, r.seats, r.message, r.contact_phone, r.status, r.notes, r.handled_at, r.created_at,
           o.name AS org_name, o.name_zh AS org_name_zh, o.slug AS org_slug, o.status AS org_status, o.plan, o.seat_limit,
           o.signup_source, o.trial_started_at, o.trial_ends_at, s.market,
           u.id AS req_id, u.name AS req_name, u.email AS req_email, h.id AS op_id, h.email AS op_email
    FROM upgrade_requests r
    JOIN organisations o ON o.id = r.org_id
    LEFT JOIN org_settings s ON s.org_id = o.id
    LEFT JOIN users u ON u.id = r.requested_by
    LEFT JOIN users h ON h.id = r.handled_by
    WHERE (${f.id ?? null}::uuid IS NULL OR r.id = ${f.id ?? null}::uuid)
      AND (${f.status ?? null}::text IS NULL OR r.status = ${f.status ?? null}::text)
    ORDER BY (r.status IN ('open', 'contacted')) DESC, r.created_at DESC
    LIMIT 500
  `) as UpgradeRequestDbRow[]
}

export interface UpgradeRequestUpdate {
  id: string
  status: string
  notes: string | null
  handledBy: string
  /** Converting: the organisation gets this plan and seat limit, and its trial end is cleared. */
  convert: { orgId: string; plan: string; seats: number | null } | null
}

/**
 * Move an open / contacted request (and, when converting, the organisation),
 * with the audit inserts, in one transaction. A request another operator
 * closed first raises `nexus_guard:request_closed`.
 */
export async function updateUpgradeRequest(sql: Sql, u: UpgradeRequestUpdate, audit: AuditQuery[]): Promise<void> {
  await sql.transaction([
    sql`
      WITH u AS (
        UPDATE upgrade_requests SET status = ${u.status}, notes = ${u.notes}, handled_by = ${u.handledBy}, handled_at = now()
         WHERE id = ${u.id} AND status IN ('open', 'contacted')
        RETURNING id
      )
      SELECT nexus_guard((SELECT count(*) FROM u) = 1, 'request_closed')
    `,
    ...(u.convert
      ? [
          sql`UPDATE organisations SET plan = ${u.convert.plan}, seat_limit = ${u.convert.seats}, trial_ends_at = NULL
          WHERE id = ${u.convert.orgId} AND kind = 'tenant'`,
        ]
      : []),
    ...audit,
  ])
}
