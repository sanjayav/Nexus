import { z } from 'zod'
import { route, created } from '../server/http/route.js'
import { AppError, httpError } from '../server/http/errors.js'
import { q } from '../server/http/validate.js'
import type { SessionContext } from '../server/http/context.js'
import { audit } from '../server/platform/audit.js'
import { loadOrgSettings } from '../server/tenancy/orgSettings.js'
import {
  certificateCreateSchema,
  certificateUpdateSchema,
  creditCreateSchema,
  creditPatchSchema,
  computeLedgerTotals,
  CN_RESIDUAL_FACTOR_KG_PER_KWH,
} from '../server/ledger/greenLedger.js'
import {
  certificateTotalsInput,
  creditTotalsInput,
  deactivateLedgerEntry,
  findCertificate,
  findCredit,
  insertCertificate,
  insertCredit,
  listCertificates,
  listCredits,
  orgResidualFactorKgPerKwh,
  purchasedElectricityMwh,
  updateCertificate,
  updateCredit,
  type CertRecord,
  type CertValues,
  type CreditRecord,
  type CreditValues,
} from '../server/ledger/repo.js'

/**
 * Green power (绿证 / 绿电交易 / I-REC / PPA) and carbon-credit ledger.
 *
 *   GET    /api/green-certificates?year=2025[&kind=eac|credit]      data.view
 *            → { certificates, credits, totals }
 *   GET    /api/green-certificates?view=totals&year=2025[&purchased_mwh=…][&residual_factor=…]
 *            → LedgerTotals (market-based Scope 2 inputs + CN-SSE climate figures)
 *   POST   /api/green-certificates   { kind: 'eac', … } | { kind: 'credit', … }   data.upload
 *   PUT    /api/green-certificates?kind=eac|credit&id=<uuid>   partial patch       data.upload
 *   DELETE /api/green-certificates?kind=eac|credit&id=<uuid>   soft delete         data.upload
 *
 * purchased_mwh defaults to the org's Scope 2 electricity activity_data for
 * the year (kWh / MWh rows). residual_factor defaults to the MEE/NBS 2023
 * China residual factor (0.6096 kgCO2/kWh) for market 'cn' orgs, else null
 * (market-based tCO2e is then not computed).
 */

function num(v: unknown): number | null {
  if (v == null) return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

function normaliseCert(r: CertRecord) {
  const d = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : v)
  return { ...r, mwh: num(r.mwh), period_start: d(r.period_start), period_end: d(r.period_end) }
}
function normaliseCredit(r: CreditRecord) {
  const d = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : v)
  return { ...r, tco2e: num(r.tco2e), retired_on: d(r.retired_on) }
}

/** Create-body → stored certificate columns (absent optionals are NULL). */
function certValues(b: z.infer<typeof certificateCreateSchema>): CertValues {
  return {
    instrument_type: b.instrument_type,
    mwh: b.mwh,
    period_start: b.period_start,
    period_end: b.period_end,
    certificate_id: b.certificate_id ?? null,
    facility_id: b.facility_id ?? null,
    entity_id: b.entity_id ?? null,
    supplier: b.supplier ?? null,
    energy_source: b.energy_source ?? null,
    province: b.province ?? null,
    evidence_id: b.evidence_id ?? null,
    notes: b.notes ?? null,
  }
}

/** Create-body → stored credit columns (absent optionals are NULL). */
function creditValues(b: z.infer<typeof creditCreateSchema> & { retired: boolean }): CreditValues {
  return {
    standard: b.standard,
    tco2e: b.tco2e,
    vintage: b.vintage ?? null,
    registry_id: b.registry_id ?? null,
    project_name: b.project_name ?? null,
    project_type: b.project_type ?? null,
    retired: b.retired,
    retired_on: b.retired_on ?? null,
    reporting_year: b.reporting_year ?? null,
    purpose: b.purpose ?? null,
    evidence_id: b.evidence_id ?? null,
    notes: b.notes ?? null,
  }
}

const listQuery = z.object({
  year: z.preprocess((v: unknown) => (Array.isArray(v) ? (v as unknown[])[0] : v), z.unknown()).optional(),
  kind: q.enum(['eac', 'credit']).optional(),
  view: q.enum(['totals']).optional(),
  purchased_mwh: q.string(40).optional(),
  residual_factor: q.string(40).optional(),
})

const targetQuery = z.object({ kind: q.enum(['eac', 'credit']), id: q.uuid() })

/** The reporting year asked for; anything outside 2000–2100 means "last year". */
function yearOf(raw: unknown): number {
  const y = Number(raw)
  return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : new Date().getUTCFullYear() - 1
}

function actorOf(ctx: SessionContext) {
  return { actor: ctx.principal.sub, actorUserId: ctx.principal.userId, ip: ctx.ip }
}

export default route({ auth: 'session' })
  .get({
    permission: 'data.view',
    query: listQuery,
    handler: async (ctx) => {
      const sql = ctx.sql
      const orgId = ctx.orgId
      const year = yearOf(ctx.query.year)
      const kind = ctx.query.kind ?? ''

      const certs = kind === 'credit' ? [] : await listCertificates(sql, orgId, year)
      const credits = kind === 'eac' ? [] : await listCredits(sql, orgId, year)

      const settings = await loadOrgSettings(sql, orgId)
      const purchased = num(ctx.query.purchased_mwh) ?? (await purchasedElectricityMwh(sql, orgId, year))
      // Residual factor: the caller's what-if value, else the organisation's own residual-mix
      // factor for the year, else the national one for mainland China organisations.
      const factor =
        num(ctx.query.residual_factor) ??
        (await orgResidualFactorKgPerKwh(sql, orgId, year)) ??
        (settings.market === 'cn' ? CN_RESIDUAL_FACTOR_KG_PER_KWH : null)
      // Totals always use both ledgers, regardless of `kind`.
      const allCerts = kind === 'credit' ? await certificateTotalsInput(sql, orgId, year) : certs
      const allCredits = kind === 'eac' ? await creditTotalsInput(sql, orgId) : credits
      const totals = computeLedgerTotals({
        year,
        certificates: allCerts,
        credits: allCredits,
        purchasedMwh: purchased,
        residualFactorKgPerKwh: factor,
      })

      if (ctx.query.view === 'totals') return totals
      return { year, certificates: certs.map(normaliseCert), credits: credits.map(normaliseCredit), totals }
    },
  })
  .post({
    permission: 'data.upload',
    body: z.looseObject({ kind: z.enum(['eac', 'credit']) }),
    handler: async (ctx) => {
      const sql = ctx.sql
      const orgId = ctx.orgId
      const { actor, actorUserId, ip } = actorOf(ctx)
      if (ctx.body.kind === 'eac') {
        const b = certificateCreateSchema.parse(ctx.req.body)
        const row = await insertCertificate(sql, orgId, actor, certValues(b))
        if (!row)
          throw new AppError(500, 'server_error', { log: 'energy_attribute_certificates insert returned no row' })
        await audit({
          orgId,
          userId: actorUserId,
          action: 'green_certificate.create',
          resourceType: 'energy_attribute_certificate',
          resourceId: row.id,
          details: {
            instrument_type: b.instrument_type,
            mwh: b.mwh,
            period: [b.period_start, b.period_end],
            certificate_id: b.certificate_id ?? null,
          },
          ip,
        })
        return created({ certificate: normaliseCert(row) })
      }
      const b = creditCreateSchema.parse(ctx.req.body)
      const row = await insertCredit(sql, orgId, actor, creditValues({ ...b, retired: b.retired ?? true }))
      if (!row) throw new AppError(500, 'server_error', { log: 'carbon_credits insert returned no row' })
      await audit({
        orgId,
        userId: actorUserId,
        action: 'carbon_credit.create',
        resourceType: 'carbon_credit',
        resourceId: row.id,
        details: {
          standard: b.standard,
          tco2e: b.tco2e,
          vintage: b.vintage ?? null,
          registry_id: b.registry_id ?? null,
        },
        ip,
      })
      return created({ credit: normaliseCredit(row) })
    },
  })
  .on(['PUT', 'PATCH'], {
    permission: 'data.upload',
    query: targetQuery,
    handler: async (ctx) => {
      const sql = ctx.sql
      const orgId = ctx.orgId
      const { id, kind } = ctx.query
      const { actor, actorUserId, ip } = actorOf(ctx)
      if (kind === 'eac') {
        const patch = certificateUpdateSchema.parse(ctx.req.body ?? {})
        const cur = await findCertificate(sql, orgId, id)
        if (!cur) throw httpError.notFound('certificate_not_found')
        const n = { ...normaliseCert(cur), ...patch } as Record<string, unknown>
        if (String(n.period_start) > String(n.period_end)) throw httpError.badRequest('invalid_period')
        const row = await updateCertificate(sql, orgId, id, actor, {
          instrument_type: n.instrument_type as string,
          mwh: n.mwh as number,
          period_start: n.period_start as string,
          period_end: n.period_end as string,
          certificate_id: (n.certificate_id as string | null) ?? null,
          facility_id: (n.facility_id as string | null) ?? null,
          entity_id: (n.entity_id as string | null) ?? null,
          supplier: (n.supplier as string | null) ?? null,
          energy_source: (n.energy_source as string | null) ?? null,
          province: (n.province as string | null) ?? null,
          evidence_id: (n.evidence_id as string | null) ?? null,
          notes: (n.notes as string | null) ?? null,
        })
        await audit({
          orgId,
          userId: actorUserId,
          action: 'green_certificate.update',
          resourceType: 'energy_attribute_certificate',
          resourceId: id,
          details: { fields: Object.keys(patch) },
          ip,
        })
        return { certificate: normaliseCert(row as CertRecord) }
      }
      const patch = creditPatchSchema.parse(ctx.req.body ?? {})
      const cur = await findCredit(sql, orgId, id)
      if (!cur) throw httpError.notFound('credit_not_found')
      const n = { ...normaliseCredit(cur), ...patch } as Record<string, unknown>
      const row = await updateCredit(sql, orgId, id, actor, {
        standard: n.standard as string,
        tco2e: n.tco2e as number,
        vintage: (n.vintage as number | null) ?? null,
        registry_id: (n.registry_id as string | null) ?? null,
        project_name: (n.project_name as string | null) ?? null,
        project_type: (n.project_type as string | null) ?? null,
        retired: n.retired as boolean,
        retired_on: (n.retired_on as string | null) ?? null,
        reporting_year: (n.reporting_year as number | null) ?? null,
        purpose: (n.purpose as string | null) ?? null,
        evidence_id: (n.evidence_id as string | null) ?? null,
        notes: (n.notes as string | null) ?? null,
      })
      await audit({
        orgId,
        userId: actorUserId,
        action: 'carbon_credit.update',
        resourceType: 'carbon_credit',
        resourceId: id,
        details: { fields: Object.keys(patch) },
        ip,
      })
      return { credit: normaliseCredit(row as CreditRecord) }
    },
  })
  .delete({
    permission: 'data.upload',
    query: targetQuery,
    handler: async (ctx) => {
      const sql = ctx.sql
      const orgId = ctx.orgId
      const { id, kind } = ctx.query
      const { actor, actorUserId, ip } = actorOf(ctx)
      if (!(await deactivateLedgerEntry(sql, orgId, kind, id, actor)))
        throw httpError.notFound(kind === 'eac' ? 'certificate_not_found' : 'credit_not_found')
      await audit({
        orgId,
        userId: actorUserId,
        action: kind === 'eac' ? 'green_certificate.delete' : 'carbon_credit.delete',
        resourceType: kind === 'eac' ? 'energy_attribute_certificate' : 'carbon_credit',
        resourceId: id,
        details: { soft_delete: true },
        ip,
      })
      return { ok: true }
    },
  })
