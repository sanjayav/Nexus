/**
 * /api/blockchain — the organisation's tamper-evident ledger (server/ledger/hashChain.ts),
 * per-value audit trails (audit_event) and external anchors of the chain tip
 * (OpenTimestamps).
 *
 *   GET ?view=trail&data_value_id=     audit events of one data value (tenant-scoped; foreign → [])
 *       ?view=hash&data_value_id=      latest hash of one data value (foreign → 404)
 *       ?view=verify                   recompute the organisation's chain
 *       ?view=anchors                  anchor history
 *       ?view=anchor-receipt&anchor_id=  the raw .ots receipt
 *       (no view)                      ledger records (legacy list)
 *   POST anchor-tip                    submit the chain tip to an OpenTimestamps calendar (reports.publish)
 *        emit { data_value_id, event_type, comment? }  hash-chained audit event on a data value
 *        (no action) { record_type, … } append a record to the ledger (legacy create)
 */
import { z } from 'zod'
import { defineAction, type Registry } from '../http/registry.js'
import type { SessionContext } from '../http/context.js'
import { AppError, httpError } from '../http/errors.js'
import { created } from '../http/route.js'
import { log } from '../http/log.js'
import { firstRow } from '../platform/pgSql.js'
import { appendChainRecord, verifyChain } from './hashChain.js'
import { emitAuditEvent, getPlatformRole } from '../collection/workflow.js'
import { loadOwnedDataValue } from '../tenancy/tenancy.js'

const OTS_CALENDAR_URL = 'https://a.pool.opentimestamps.org/digest'
const OTS_TIMEOUT_MS = 15_000

const first = (v: unknown): unknown => (Array.isArray(v) ? (v as unknown[])[0] : v)
/** Legacy data_value ids: the column is a uuid; a malformed id is refused by Postgres as invalid_input. */
const qDataValueId = z.preprocess(first, z.string().trim().min(1).max(100))
const qText = (max: number) => z.preprocess(first, z.string().max(max))
/** Each view schema pins its own name, so a query cannot be replayed into another view. */
const view = <N extends string>(name: N) => z.preprocess(first, z.literal(name))

const AUDIT_EVENT_TYPES = [
  'entered',
  'submitted',
  'reviewed',
  'approved',
  'rejected',
  'published',
  'assigned',
  'overridden',
] as const

export const ledgerViewQueries = {
  trail: z.object({ view: view('trail'), data_value_id: qDataValueId }),
  hash: z.object({ view: view('hash'), data_value_id: qDataValueId }),
  verify: z.object({ view: view('verify') }),
  anchors: z.object({ view: view('anchors') }),
  'anchor-receipt': z.object({ view: view('anchor-receipt'), anchor_id: z.preprocess(first, z.guid()) }),
  records: z.object({
    view: view('records'),
    record_type: qText(60).optional(),
    status: qText(30).optional(),
    facility_name: qText(200).optional(),
  }),
} as const

export const ledgerActionBodies = {
  'anchor-tip': z.object({ action: z.literal('anchor-tip') }),
  emit: z.object({
    action: z.literal('emit'),
    data_value_id: z.string().trim().min(1).max(100),
    event_type: z.enum(AUDIT_EVENT_TYPES),
    comment: z.string().max(4000).optional(),
  }),
  'create-record': z.object({
    action: z.literal('create-record'),
    record_type: z.string().trim().min(1).max(60),
    reference_id: z.string().max(200).nullish(),
    facility_name: z.string().max(200).nullish(),
    event_type: z.string().max(60).nullish(),
    metadata: z.record(z.string(), z.unknown()).nullish(),
  }),
} as const

// trail / hash: a legacy data value belongs to the org server/tenancy/tenancy.ts DATA_VALUE_OWNER_EXPR names.
export const ledgerViews = {
  trail: defineAction({
    permission: 'member',
    schema: ledgerViewQueries.trail,
    run: (ctx: SessionContext, i) => ctx.sql`
      SELECT ae.*, u.name AS actor_name, u.email AS actor_email
      FROM audit_event ae
      JOIN data_value dv ON dv.id = ae.data_value_id
      LEFT JOIN users eu ON eu.id = dv.entered_by
      LEFT JOIN reporting_year ry ON ry.id = dv.reporting_year_id
      LEFT JOIN users u ON u.id = ae.actor_user_id
      WHERE ae.data_value_id = ${i.data_value_id}
        AND COALESCE((to_jsonb(dv) ->> 'org_id')::uuid, eu.org_id, ry.organisation_id) = ${ctx.orgId}
      ORDER BY ae.timestamp ASC
    `,
  }),

  hash: defineAction({
    permission: 'member',
    schema: ledgerViewQueries.hash,
    run: async (ctx: SessionContext, i) => {
      const rows = await ctx.sql`
        SELECT dv.value_hash, dv.status
        FROM data_value dv
        LEFT JOIN users eu ON eu.id = dv.entered_by
        LEFT JOIN reporting_year ry ON ry.id = dv.reporting_year_id
        WHERE dv.id = ${i.data_value_id}
          AND COALESCE((to_jsonb(dv) ->> 'org_id')::uuid, eu.org_id, ry.organisation_id) = ${ctx.orgId}
      `
      const row = rows.at(0)
      if (!row) throw httpError.notFound()
      return row
    },
  }),

  verify: defineAction({
    permission: 'member',
    schema: ledgerViewQueries.verify,
    run: (ctx: SessionContext) => verifyChain(ctx.sql, ctx.orgId),
  }),

  anchors: defineAction({
    permission: 'member',
    schema: ledgerViewQueries.anchors,
    run: (ctx: SessionContext) => ctx.sql`
      SELECT id, tip_hash, tip_block_number, anchor_method, calendar_url,
             receipt_size, status, error_message, anchored_at, confirmed_at, bitcoin_block_height
      FROM chain_anchors
      WHERE org_id = ${ctx.orgId}
      ORDER BY anchored_at DESC
      LIMIT 50
    `,
  }),

  'anchor-receipt': defineAction({
    permission: 'member',
    schema: ledgerViewQueries['anchor-receipt'],
    run: async (ctx: SessionContext, i) => {
      const rows = (await ctx.sql`
        SELECT tip_hash, receipt FROM chain_anchors WHERE id = ${i.anchor_id} AND org_id = ${ctx.orgId}
      `) as Array<{ tip_hash: string; receipt: Buffer | null }>
      const row = rows.at(0)
      if (!row?.receipt) throw httpError.notFound()
      return ctx.send.file({
        bytes: row.receipt,
        contentType: 'application/vnd.opentimestamps.v1',
        filename: `${row.tip_hash.slice(2, 18)}.ots`,
      })
    },
  }),

  /** Ledger records, newest first (legacy list: GET without `view`). */
  records: defineAction({
    permission: 'member',
    schema: ledgerViewQueries.records,
    run: (ctx: SessionContext, i) => ctx.sql`
      SELECT *
      FROM blockchain_records
      WHERE org_id = ${ctx.orgId}
        AND (${i.record_type || null}::text IS NULL OR record_type = ${i.record_type || null})
        AND (${i.status || null}::text IS NULL OR status = ${i.status || null})
        AND (${i.facility_name || null}::text IS NULL OR facility_name ILIKE '%' || ${i.facility_name || ''} || '%')
      ORDER BY block_number DESC
    `,
  }),
} satisfies Registry<SessionContext>

/**
 * POST the tip's 32-byte digest to a public OpenTimestamps calendar and keep
 * the partial receipt. It stays 'pending' until the calendar's Bitcoin
 * attestation lands (typically 1–6 hours). A calendar failure is recorded as a
 * 'failed' anchor and answered 502 anchor_failed; its detail is logged only.
 */
async function anchorTip(ctx: SessionContext) {
  const tipRows = (await ctx.sql`
    SELECT data_hash, block_number FROM blockchain_records
    WHERE org_id = ${ctx.orgId}
    ORDER BY block_number DESC LIMIT 1
  `) as Array<{ data_hash: string; block_number: number }>
  const tip = tipRows.at(0)
  if (!tip) throw httpError.badRequest('chain_empty')

  // The same tip anchored in the last minute: answer that anchor instead of a second one.
  const recent = (await ctx.sql`
    SELECT id FROM chain_anchors
    WHERE org_id = ${ctx.orgId} AND tip_hash = ${tip.data_hash} AND anchored_at > now() - interval '1 minute'
  `) as Array<{ id: string }>
  const already = recent.at(0)
  if (already) return { ok: true, alreadyAnchored: true, anchor_id: already.id }

  const digest = Buffer.from(tip.data_hash.startsWith('0x') ? tip.data_hash.slice(2) : tip.data_hash, 'hex')
  if (digest.length !== 32) {
    throw new AppError(409, 'anchor_failed', {
      log: `chain tip ${tip.block_number} is ${digest.length} bytes, expected 32`,
    })
  }

  const recordFailure = async (detail: string): Promise<never> => {
    await ctx.sql`
      INSERT INTO chain_anchors (org_id, tip_hash, tip_block_number, calendar_url, status, error_message)
      VALUES (${ctx.orgId}, ${tip.data_hash}, ${tip.block_number}, ${OTS_CALENDAR_URL}, 'failed', ${detail.slice(0, 500)})
    `
    throw httpError.badGateway('anchor_failed', { log: `OpenTimestamps: ${detail}` })
  }

  let receipt: Buffer
  try {
    const res = await fetch(OTS_CALENDAR_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.opentimestamps.v1',
        'Content-Type': 'application/vnd.opentimestamps.v1',
        'User-Agent': 'nexus-esg-platform/1.0',
      },
      body: digest,
      signal: AbortSignal.timeout(OTS_TIMEOUT_MS),
    })
    if (!res.ok) return await recordFailure(`HTTP ${res.status}`)
    receipt = Buffer.from(await res.arrayBuffer())
  } catch (e) {
    if (e instanceof AppError) throw e
    log.warn('anchor calendar unreachable', { orgId: ctx.orgId, err: e })
    return recordFailure(e instanceof Error && e.name === 'TimeoutError' ? 'calendar timeout' : 'calendar unreachable')
  }

  const rows = (await ctx.sql`
    INSERT INTO chain_anchors (org_id, tip_hash, tip_block_number, calendar_url, receipt, receipt_size, status)
    VALUES (${ctx.orgId}, ${tip.data_hash}, ${tip.block_number}, ${OTS_CALENDAR_URL}, ${receipt}, ${receipt.length}, 'pending')
    RETURNING id, anchored_at
  `) as Array<{ id: string; anchored_at: string }>
  const anchor = firstRow(rows, 'INSERT INTO chain_anchors')
  return created({
    ok: true,
    anchor_id: anchor.id,
    tip_hash: tip.data_hash,
    tip_block: tip.block_number,
    receipt_size: receipt.length,
    anchored_at: anchor.anchored_at,
    status: 'pending',
    note: 'Submitted to OpenTimestamps calendar. Partial receipt stored. Full Bitcoin confirmation typically 1-6 hours.',
  })
}

export const ledgerActions = {
  /** Chain anchoring is a privileged audit operation. */
  'anchor-tip': defineAction({
    permission: 'reports.publish',
    schema: ledgerActionBodies['anchor-tip'],
    run: (ctx: SessionContext) => anchorTip(ctx),
  }),

  /** Only the owning organisation may extend a value's audit chain. */
  emit: defineAction({
    permission: 'member',
    schema: ledgerActionBodies.emit,
    run: async (ctx: SessionContext, i) => {
      if (!(await loadOwnedDataValue(ctx.sql, ctx.orgId, i.data_value_id))) throw httpError.notFound()
      const result = await emitAuditEvent(ctx.sql, {
        dataValueId: i.data_value_id,
        eventType: i.event_type,
        actorUserId: ctx.principal.sub,
        actorPlatformRole: await getPlatformRole(ctx.sql, ctx.principal.sub),
        actorWorkflowRole: null,
        comment: i.comment,
      })
      return created(result)
    },
  }),

  /**
   * Append a record to the organisation's hash chain (legacy create: POST
   * without `action`). The hash links to the current tip exactly like every
   * other ledger write, so the chain still verifies afterwards.
   */
  'create-record': defineAction({
    permission: 'member',
    schema: ledgerActionBodies['create-record'],
    run: async (ctx: SessionContext, i) => {
      const { block_number } = await appendChainRecord(ctx.sql, ctx.orgId, {
        record_type: i.record_type,
        reference_id: i.reference_id ?? null,
        facility_name: i.facility_name ?? null,
        event_type: i.event_type ?? null,
        metadata: i.metadata ?? {},
      })
      const rows =
        await ctx.sql`SELECT * FROM blockchain_records WHERE org_id = ${ctx.orgId} AND block_number = ${block_number} LIMIT 1`
      return created(rows.at(0))
    },
  }),
} satisfies Registry<SessionContext>
