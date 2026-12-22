/**
 * Live anomaly feed: view `anomaly-scan`, actions update-anomaly-status /
 * suppress-anomaly / restore-anomaly. Every scanned anomaly carries its triage
 * state (triage_status / triage_note / triage_changed_at, shared/contracts/org.ts
 * AnomalyTriage), keyed by its id `<assignment_id>|<anomaly_type>`. The rule engine (server/analytics/anomalies.ts) is
 * imported on demand so only the scan pays its load cost.
 */
import { AppError } from '../../http/errors.js'
import { q } from '../../http/validate.js'
import { audit } from '../../platform/audit.js'
import { appendChainRecord } from '../../ledger/hashChain.js'
import type { Anomaly, AssignmentLike, HistoricalPoint } from '../../analytics/anomalies.js'
import {
  ANOMALY_KEY_PATTERN,
  restoreAnomalyBody,
  suppressAnomalyBody,
  updateAnomalyStatusBody,
  type AnomalyStatus,
} from '../../../shared/contracts/org.js'
import { assertAssignmentVisible, callerScope } from '../../collection/collection.js'
import { firstRow, orgAction, viewQuery } from '../kit.js'

const SEVERITY_ORDER = { critical: 0, warn: 1, info: 2 } as const
const SCAN_LIMIT_MAX = 500

/** Dates from the driver may be Date objects; the feed sorts and renders ISO strings. */
const toIso = (v: unknown): string => {
  if (typeof v === 'string') return v
  if (v instanceof Date) return v.toISOString()
  return ''
}

const EMPTY_SCAN = {
  anomalies: [],
  total: 0,
  summary: { total: 0, critical: 0, warn: 0, info: 0, suppressed_total: 0, by_type: {} },
}

export const views = {
  /** scope: 'mine' narrows to the caller's own items; any other value scans the organisation's submitted work. */
  'anomaly-scan': orgAction({
    permission: 'analytics.view',
    schema: viewQuery('anomaly-scan', {
      scope: q.string(200).optional(),
      include_suppressed: q.string(5).optional(),
      limit: q.int(1, 100_000).optional(),
    }),
    run: async (ctx, input) => {
      const { sql, orgId } = ctx
      const includeSuppressed = input.include_suppressed === '1'
      const limit = Math.min(input.limit ?? 100, SCAN_LIMIT_MAX)

      const meRows = (await ctx.db`SELECT email FROM users WHERE id = ${ctx.principal.sub}`) as Array<{ email: string }>
      const me = firstRow(meRows)
      const callerEmail = (me?.email ?? ctx.principal.email).toLowerCase()
      // An entity-scoped caller (subsidiary lead, plant manager) scans only their subtree:
      // peer values and suppressions of other units are never read for them.
      const scope = await callerScope(ctx)
      const assignments = (
        input.scope === 'mine'
          ? await sql`
            SELECT qa.id, qa.questionnaire_item_id, qa.entity_id, oe.name AS entity_name,
                   qa.gri_code, qa.line_item, qa.unit, qa.value::float AS value,
                   (SELECT to_jsonb(qi) ->> 'line_item_zh' FROM questionnaire_item qi WHERE qi.id = qa.questionnaire_item_id) AS line_item_zh,
                   qa.response_type, qa.narrative_body, qa.status, qa.evidence_ids,
                   qa.due_date, qa.last_updated
            FROM question_assignments qa
            JOIN org_entities oe ON oe.id = qa.entity_id
            WHERE qa.org_id = ${orgId}
              AND lower(qa.assignee_email) = ${callerEmail}
              AND qa.status IN ('in_progress','submitted','reviewed','approved')
            ORDER BY qa.last_updated DESC NULLS LAST
            LIMIT 400
          `
          : await sql`
            SELECT qa.id, qa.questionnaire_item_id, qa.entity_id, oe.name AS entity_name,
                   qa.gri_code, qa.line_item, qa.unit, qa.value::float AS value,
                   (SELECT to_jsonb(qi) ->> 'line_item_zh' FROM questionnaire_item qi WHERE qi.id = qa.questionnaire_item_id) AS line_item_zh,
                   qa.response_type, qa.narrative_body, qa.status, qa.evidence_ids,
                   qa.due_date, qa.last_updated
            FROM question_assignments qa
            JOIN org_entities oe ON oe.id = qa.entity_id
            WHERE qa.org_id = ${orgId}
              AND qa.status IN ('submitted','reviewed','approved')
              AND (${scope.orgWide}::boolean OR qa.entity_id = ANY(${[...scope.entityIds]}::uuid[])
                   OR qa.reviewer_user_id::text = ${ctx.principal.sub} OR qa.approver_user_id::text = ${ctx.principal.sub})
            ORDER BY qa.last_updated DESC NULLS LAST
            LIMIT 600
          `
      ) as AssignmentLike[]
      // The full result shape even when empty, so clients need no defaults.
      if (assignments.length === 0) return EMPTY_SCAN

      const itemIds = [...new Set(assignments.map((a) => a.questionnaire_item_id))]
      const historyRows = (await sql`
        SELECT questionnaire_item_id, year, value::float AS value
        FROM historical_value
        WHERE questionnaire_item_id = ANY(${itemIds}::uuid[])
      `) as Array<{ questionnaire_item_id: string; year: number; value: number }>
      const historyByItem = new Map<string, HistoricalPoint[]>()
      for (const h of historyRows) {
        const arr = historyByItem.get(h.questionnaire_item_id) ?? []
        arr.push({ questionnaire_item_id: h.questionnaire_item_id, year: h.year, value: h.value })
        historyByItem.set(h.questionnaire_item_id, arr)
      }
      // Peer values per code: every approved value across units.
      const peerByCode = new Map<string, number[]>()
      for (const a of assignments) {
        if (a.value == null || a.status !== 'approved') continue
        const arr = peerByCode.get(a.gri_code) ?? []
        arr.push(a.value)
        peerByCode.set(a.gri_code, arr)
      }

      const { detectAnomaliesForAssignment } = await import('../../analytics/anomalies.js')
      const detected: Anomaly[] = []
      for (const a of assignments) {
        const history = historyByItem.get(a.questionnaire_item_id) ?? []
        const peers = (peerByCode.get(a.gri_code) ?? []).filter((v) => v !== (a.value ?? NaN))
        detected.push(...detectAnomaliesForAssignment(a, history, peers, ctx.locale))
      }

      const suppressions = (await sql`
        SELECT asg.assignment_id, asg.anomaly_type, asg.reason, asg.suppressed_at, u.name AS suppressed_by_name
        FROM anomaly_suppressions asg
        LEFT JOIN users u ON u.id = asg.suppressed_by
        WHERE asg.org_id = ${orgId}
      `) as Array<{
        assignment_id: string
        anomaly_type: string
        reason: string
        suppressed_at: string
        suppressed_by_name: string
      }>
      // Org-wide callers see every suppression; others only those on what they scanned.
      const visible = new Set(assignments.map((a) => a.id))
      const inScope = scope.orgWide ? suppressions : suppressions.filter((s) => visible.has(s.assignment_id))
      const supMap = new Map<string, { by: string; reason: string; at: string }>()
      for (const s of inScope)
        supMap.set(`${s.assignment_id}|${s.anomaly_type}`, {
          by: s.suppressed_by_name,
          reason: s.reason,
          at: s.suppressed_at,
        })

      // Triage state, by anomaly id (= the key update-anomaly-status writes).
      const triageRows =
        detected.length === 0
          ? []
          : ((await sql`
        SELECT anomaly_key, status, note, changed_at
          FROM anomaly_status
         WHERE org_id = ${orgId} AND anomaly_key = ANY(${detected.map((d) => d.id)}::text[])
      `) as Array<{
              anomaly_key: string
              status: AnomalyStatus
              note: string | null
              changed_at: string | Date | null
            }>)
      const triage = new Map(triageRows.map((r) => [r.anomaly_key, r]))

      let results: Anomaly[] = detected.map((d) => {
        const tr = triage.get(d.id)
        return {
          ...d,
          suppressed: supMap.get(d.id),
          triage_status: tr?.status ?? 'open',
          triage_note: tr?.note ?? null,
          triage_changed_at: tr?.changed_at == null ? null : toIso(tr.changed_at),
        }
      })
      if (!includeSuppressed) results = results.filter((d) => !d.suppressed)
      for (const r of results) {
        r.last_updated = toIso(r.last_updated)
        r.due_date = toIso(r.due_date)
      }
      // critical > warn > info, newest first.
      results.sort(
        (a, b) =>
          SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
          (b.last_updated ?? '').localeCompare(a.last_updated ?? ''),
      )

      const summary = {
        total: results.length,
        critical: results.filter((r) => r.severity === 'critical').length,
        warn: results.filter((r) => r.severity === 'warn').length,
        info: results.filter((r) => r.severity === 'info').length,
        suppressed_total: inScope.length,
        by_type: results.reduce<Record<string, number>>((acc, r) => {
          acc[r.anomaly_type] = (acc[r.anomaly_type] ?? 0) + 1
          return acc
        }, {}),
      }
      return { anomalies: results.slice(0, limit), total: results.length, summary }
    },
  }),
}

export const actions = {
  'update-anomaly-status': orgAction({
    permission: 'analytics.view',
    schema: updateAnomalyStatusBody,
    run: async (ctx, b) => {
      // The key names an assignment: only one the caller can see may be triaged.
      if (!ANOMALY_KEY_PATTERN.test(b.anomaly_key))
        throw new AppError(400, 'invalid_body', { details: { field: 'anomaly_key' } })
      await assertAssignmentVisible(ctx, b.anomaly_key.slice(0, 36))
      const note = b.note || null
      const rows = (await ctx.sql`
        INSERT INTO anomaly_status (org_id, anomaly_key, status, note, changed_by)
        VALUES (${ctx.orgId}, ${b.anomaly_key}, ${b.status}, ${note}, ${ctx.principal.sub})
        ON CONFLICT (org_id, anomaly_key) DO UPDATE
          SET status = EXCLUDED.status, note = EXCLUDED.note,
              changed_by = EXCLUDED.changed_by, changed_at = now()
        RETURNING id, anomaly_key, status, note, changed_at
      `) as Array<Record<string, unknown>>
      await audit({
        orgId: ctx.orgId,
        userId: ctx.principal.sub,
        action: 'anomaly.status_change',
        resourceType: 'anomaly',
        resourceId: b.anomaly_key,
        details: { status: b.status, note },
        ip: ctx.ip,
      })
      return rows[0]
    },
  }),

  /** Suppressing a flagged anomaly is reviewer / approver authority, with a written reason. */
  'suppress-anomaly': orgAction({
    permission: 'workflow.approve',
    schema: suppressAnomalyBody,
    run: async (ctx, b) => {
      const { sql, orgId } = ctx
      if (b.reason.trim().length < 10) throw new AppError(400, 'reason_too_short')
      const owned =
        (await sql`SELECT id FROM question_assignments WHERE id = ${b.assignment_id} AND org_id = ${orgId}`) as Array<{
          id: string
        }>
      if (owned.length === 0) throw new AppError(404, 'not_found')
      await sql`
        INSERT INTO anomaly_suppressions (org_id, assignment_id, anomaly_type, reason, suppressed_by)
        VALUES (${orgId}, ${b.assignment_id}, ${b.anomaly_type}, ${b.reason}, ${ctx.principal.sub})
        ON CONFLICT (assignment_id, anomaly_type) DO UPDATE
        SET reason = EXCLUDED.reason, suppressed_by = EXCLUDED.suppressed_by, suppressed_at = now()
      `
      await appendChainRecord(sql, orgId, {
        record_type: 'anomaly_suppressed',
        reference_id: b.assignment_id,
        event_type: 'Submitted',
        facility_name: 'anomaly feed',
        metadata: { anomaly_type: b.anomaly_type, reason: b.reason, actor: ctx.principal.email },
      })
      return { ok: true }
    },
  }),

  'restore-anomaly': orgAction({
    permission: 'workflow.approve',
    schema: restoreAnomalyBody,
    run: async (ctx, b) => {
      await ctx.sql`DELETE FROM anomaly_suppressions WHERE org_id = ${ctx.orgId} AND assignment_id = ${b.assignment_id} AND anomaly_type = ${b.anomaly_type}`
      return { ok: true }
    },
  }),
}
