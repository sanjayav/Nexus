/**
 * PCAF financed-emissions portfolio: stored holdings (pcaf_assets), the
 * portfolio summary and the Scope 3 Category 15 roll-up into activity_data.
 * The per-holding math is shared/calc/pcaf.ts; this module only stores and
 * aggregates its results. Every query is scoped to the caller's org.
 */
import { z } from 'zod'
import type { Sql } from '../platform/db.js'
import { firstRow } from '../platform/pgSql.js'
import { AppError, httpError } from '../http/errors.js'
import { PCAF_ASSET_CLASSES } from '../../shared/calc/pcaf.js'

export const pcafAssetSchema = z.object({
  reportingYear: z.number().int().min(1990).max(2100),
  assetClass: z.enum(PCAF_ASSET_CLASSES),
  counterpartyName: z.string().min(1).max(300),
  counterpartySector: z.string().max(120).optional(),
  counterpartyCountry: z.string().max(8).optional(),
  outstandingAmount: z.number().nonnegative().finite(),
  reportingCurrency: z.string().max(8).default('USD'),
  totalValue: z.number().nonnegative().finite().optional(),
  totalValueBasis: z.string().max(40).optional(),
  attributionFactor: z.number().nonnegative().finite(),
  reportedEmissionsScope1: z.number().nonnegative().finite().optional(),
  reportedEmissionsScope2: z.number().nonnegative().finite().optional(),
  reportedEmissionsScope3: z.number().nonnegative().finite().optional(),
  estimatedEmissions: z.number().nonnegative().finite().optional(),
  emissionsBasis: z.enum(['reported', 'physical_activity_estimate', 'economic_estimate']).optional(),
  financedEmissionsScope1: z.number().finite().optional(),
  financedEmissionsScope2: z.number().finite().optional(),
  financedEmissionsScope3: z.number().finite().optional(),
  financedEmissionsTotal: z.number().nonnegative().finite(),
  dataQualityScore: z.number().int().min(1).max(5),
  dataQualityRationale: z.string().max(2000).optional(),
  notes: z.string().max(2000).optional(),
})

export type PcafAssetInput = z.infer<typeof pcafAssetSchema>

export const syncScope3Schema = z.object({
  reportingYear: z.number().int().min(1990).max(2100),
  facilityId: z.guid(),
  periodMonth: z.number().int().min(1).max(12).default(12),
})

export type SyncScope3Input = z.infer<typeof syncScope3Schema>

export interface PcafAssetRow {
  id: string
  org_id: string
  reporting_year: number
  asset_class: string
  counterparty_name: string
  counterparty_sector: string | null
  counterparty_country: string | null
  outstanding_amount: number
  reporting_currency: string
  total_value: number | null
  total_value_basis: string | null
  attribution_factor: number
  reported_emissions_scope1: number | null
  reported_emissions_scope2: number | null
  reported_emissions_scope3: number | null
  estimated_emissions: number | null
  emissions_basis: string | null
  financed_emissions_scope1: number | null
  financed_emissions_scope2: number | null
  financed_emissions_scope3: number | null
  financed_emissions_total: number
  data_quality_score: number
  data_quality_rationale: string | null
  notes: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

/** numeric columns arrive as strings from Postgres. */
const num = (v: unknown): number => {
  if (v === null || v === undefined) return 0
  const n = typeof v === 'number' ? v : parseFloat(String(v))
  return Number.isFinite(n) ? n : 0
}

// ─── Holdings ────────────────────────────────────────────────

export async function listAssets(
  sql: Sql,
  orgId: string,
  year: number,
  assetClass: string | null,
): Promise<PcafAssetRow[]> {
  return (await sql`
    SELECT id, org_id, reporting_year, asset_class,
           counterparty_name, counterparty_sector, counterparty_country,
           outstanding_amount, reporting_currency, total_value, total_value_basis,
           attribution_factor,
           reported_emissions_scope1, reported_emissions_scope2, reported_emissions_scope3,
           estimated_emissions, emissions_basis,
           financed_emissions_scope1, financed_emissions_scope2, financed_emissions_scope3,
           financed_emissions_total, data_quality_score, data_quality_rationale,
           notes, created_by, created_at, updated_at
    FROM pcaf_assets
    WHERE org_id = ${orgId}
      AND reporting_year = ${year}
      AND (${assetClass}::text IS NULL OR asset_class = ${assetClass}::text)
    ORDER BY financed_emissions_total DESC NULLS LAST, created_at DESC
    LIMIT 2000
  `) as PcafAssetRow[]
}

export async function createAsset(
  sql: Sql,
  orgId: string,
  userId: string | null,
  b: PcafAssetInput,
): Promise<PcafAssetRow> {
  const rows = (await sql`
    INSERT INTO pcaf_assets (
      org_id, reporting_year, asset_class,
      counterparty_name, counterparty_sector, counterparty_country,
      outstanding_amount, reporting_currency, total_value, total_value_basis,
      attribution_factor,
      reported_emissions_scope1, reported_emissions_scope2, reported_emissions_scope3,
      estimated_emissions, emissions_basis,
      financed_emissions_scope1, financed_emissions_scope2, financed_emissions_scope3,
      financed_emissions_total, data_quality_score, data_quality_rationale,
      notes, created_by
    ) VALUES (
      ${orgId}, ${b.reportingYear}, ${b.assetClass},
      ${b.counterpartyName}, ${b.counterpartySector ?? null}, ${b.counterpartyCountry ?? null},
      ${b.outstandingAmount}, ${b.reportingCurrency}, ${b.totalValue ?? null}, ${b.totalValueBasis ?? null},
      ${b.attributionFactor},
      ${b.reportedEmissionsScope1 ?? null}, ${b.reportedEmissionsScope2 ?? null}, ${b.reportedEmissionsScope3 ?? null},
      ${b.estimatedEmissions ?? null}, ${b.emissionsBasis ?? null},
      ${b.financedEmissionsScope1 ?? null}, ${b.financedEmissionsScope2 ?? null}, ${b.financedEmissionsScope3 ?? null},
      ${b.financedEmissionsTotal}, ${b.dataQualityScore}, ${b.dataQualityRationale ?? null},
      ${b.notes ?? null}, ${userId}
    )
    RETURNING id, org_id, reporting_year, asset_class,
              counterparty_name, counterparty_sector, counterparty_country,
              outstanding_amount, reporting_currency, total_value, total_value_basis,
              attribution_factor,
              reported_emissions_scope1, reported_emissions_scope2, reported_emissions_scope3,
              estimated_emissions, emissions_basis,
              financed_emissions_scope1, financed_emissions_scope2, financed_emissions_scope3,
              financed_emissions_total, data_quality_score, data_quality_rationale,
              notes, created_by, created_at, updated_at
  `) as PcafAssetRow[]
  return firstRow(rows, 'INSERT INTO pcaf_assets')
}

export async function deleteAsset(sql: Sql, orgId: string, id: string): Promise<string> {
  const rows = (await sql`
    DELETE FROM pcaf_assets WHERE id = ${id} AND org_id = ${orgId}
    RETURNING id
  `) as Array<{ id: string }>
  if (!rows[0]) throw httpError.notFound('pcaf_asset_not_found')
  return rows[0].id
}

// ─── Portfolio summary ───────────────────────────────────────

export interface SummaryAssetClass {
  asset_class: string
  asset_count: number
  outstanding_total: number
  financed_total: number
  financed_scope1: number
  financed_scope2: number
  financed_scope3: number
  weighted_dq: number
}

export interface PortfolioSummary {
  reporting_year: number
  total_financed_emissions: number
  total_financed_scope1: number
  total_financed_scope2: number
  total_financed_scope3: number
  total_outstanding: number
  asset_count: number
  weighted_data_quality: number
  coverage_reported_pct: number
  coverage_estimated_pct: number
  by_asset_class: SummaryAssetClass[]
  top_emitters: Array<{
    id: string
    counterparty_name: string
    asset_class: string
    outstanding_amount: number
    financed_emissions_total: number
    data_quality_score: number
  }>
}

export interface SummaryInputRow {
  id: string
  asset_class: string
  counterparty_name: string
  outstanding_amount: number | string | null
  financed_emissions_scope1: number | string | null
  financed_emissions_scope2: number | string | null
  financed_emissions_scope3: number | string | null
  financed_emissions_total: number | string | null
  data_quality_score: number | string | null
  emissions_basis: string | null
}

/**
 * Totals per scope, per-asset-class breakdown, data-quality score weighted
 * by financed emissions, coverage (% of outstanding with reported vs
 * estimated emissions) and the top 10 emitters.
 */
export function summarizePortfolio(year: number, rows: SummaryInputRow[]): PortfolioSummary {
  const totals = {
    financed: 0,
    s1: 0,
    s2: 0,
    s3: 0,
    outstanding: 0,
    dqWeightSum: 0,
    dqWeight: 0,
    reportedOut: 0,
    estimatedOut: 0,
  }
  const byClass = new Map<
    string,
    {
      count: number
      outstanding: number
      financed: number
      s1: number
      s2: number
      s3: number
      dqWeightSum: number
      dqWeight: number
    }
  >()

  for (const r of rows) {
    const out = num(r.outstanding_amount)
    const fin = num(r.financed_emissions_total)
    const s1 = num(r.financed_emissions_scope1)
    const s2 = num(r.financed_emissions_scope2)
    const s3 = num(r.financed_emissions_scope3)
    const dq = num(r.data_quality_score)
    totals.financed += fin
    totals.s1 += s1
    totals.s2 += s2
    totals.s3 += s3
    totals.outstanding += out
    if (fin > 0) {
      totals.dqWeightSum += dq * fin
      totals.dqWeight += fin
    }
    if (r.emissions_basis === 'reported') totals.reportedOut += out
    else totals.estimatedOut += out

    const slot = byClass.get(r.asset_class) ?? {
      count: 0,
      outstanding: 0,
      financed: 0,
      s1: 0,
      s2: 0,
      s3: 0,
      dqWeightSum: 0,
      dqWeight: 0,
    }
    slot.count += 1
    slot.outstanding += out
    slot.financed += fin
    slot.s1 += s1
    slot.s2 += s2
    slot.s3 += s3
    if (fin > 0) {
      slot.dqWeightSum += dq * fin
      slot.dqWeight += fin
    }
    byClass.set(r.asset_class, slot)
  }

  const by_asset_class: SummaryAssetClass[] = [...byClass.entries()]
    .map(([asset_class, v]) => ({
      asset_class,
      asset_count: v.count,
      outstanding_total: v.outstanding,
      financed_total: v.financed,
      financed_scope1: v.s1,
      financed_scope2: v.s2,
      financed_scope3: v.s3,
      weighted_dq: v.dqWeight > 0 ? v.dqWeightSum / v.dqWeight : 0,
    }))
    .sort((a, b) => b.financed_total - a.financed_total)

  const top_emitters = rows
    .map((r) => ({
      id: r.id,
      counterparty_name: r.counterparty_name,
      asset_class: r.asset_class,
      outstanding_amount: num(r.outstanding_amount),
      financed_emissions_total: num(r.financed_emissions_total),
      data_quality_score: num(r.data_quality_score),
    }))
    .sort((a, b) => b.financed_emissions_total - a.financed_emissions_total)
    .slice(0, 10)

  return {
    reporting_year: year,
    total_financed_emissions: totals.financed,
    total_financed_scope1: totals.s1,
    total_financed_scope2: totals.s2,
    total_financed_scope3: totals.s3,
    total_outstanding: totals.outstanding,
    asset_count: rows.length,
    weighted_data_quality: totals.dqWeight > 0 ? totals.dqWeightSum / totals.dqWeight : 0,
    coverage_reported_pct: totals.outstanding > 0 ? (totals.reportedOut / totals.outstanding) * 100 : 0,
    coverage_estimated_pct: totals.outstanding > 0 ? (totals.estimatedOut / totals.outstanding) * 100 : 0,
    by_asset_class,
    top_emitters,
  }
}

export async function portfolioSummary(sql: Sql, orgId: string, year: number): Promise<PortfolioSummary> {
  const rows = (await sql`
    SELECT id, asset_class, counterparty_name,
           outstanding_amount,
           financed_emissions_scope1, financed_emissions_scope2, financed_emissions_scope3,
           financed_emissions_total, data_quality_score, emissions_basis
    FROM pcaf_assets
    WHERE org_id = ${orgId} AND reporting_year = ${year}
  `) as SummaryInputRow[]
  return summarizePortfolio(year, rows)
}

// ─── Scope 3 Category 15 roll-up ─────────────────────────────

export interface SyncScope3Result {
  ok: true
  activity_data_id: string
  asset_count: number
  total_financed_emissions: number
  weighted_data_quality: number
}

/**
 * Writes one draft activity_data row (scope 3, Cat 15 — Investments) with the
 * year's total financed emissions, attached to a facility of the org.
 * Reviewers approve it through the normal queue.
 */
export async function syncScope3(
  sql: Sql,
  orgId: string,
  userId: string | null,
  b: SyncScope3Input,
): Promise<SyncScope3Result> {
  const fac = (await sql`SELECT id FROM facilities WHERE id = ${b.facilityId} AND org_id = ${orgId}`) as Array<{
    id: string
  }>
  if (fac.length === 0) throw httpError.notFound('facility_not_found')

  const rows = (await sql`
    SELECT financed_emissions_total, data_quality_score
    FROM pcaf_assets
    WHERE org_id = ${orgId} AND reporting_year = ${b.reportingYear}
  `) as Array<{ financed_emissions_total: number | string | null; data_quality_score: number | string | null }>
  if (rows.length === 0) throw new AppError(400, 'pcaf_no_assets', { params: { year: b.reportingYear } })

  let total = 0
  let dqWeightSum = 0
  let dqWeight = 0
  for (const r of rows) {
    const fin = num(r.financed_emissions_total)
    total += fin
    if (fin > 0) {
      dqWeightSum += num(r.data_quality_score) * fin
      dqWeight += fin
    }
  }
  const weightedDq = dqWeight > 0 ? dqWeightSum / dqWeight : 0

  const inserted = (await sql`
    INSERT INTO activity_data (
      org_id, facility_id, period_year, period_month, scope,
      category, subcategory, activity_value, activity_unit,
      co2e_tonnes, status, submitted_by, submitted_at, notes,
      source_calculator_id, source_method_id
    ) VALUES (
      ${orgId}, ${b.facilityId}, ${b.reportingYear}, ${b.periodMonth}, 3,
      ${'Cat 15 - Investments'}, ${'PCAF Financed Emissions'}, ${total}, ${'tCO2e'},
      ${total}, ${'draft'}, ${userId}, now(),
      ${`Aggregated from ${rows.length} PCAF assets · weighted DQ ${weightedDq.toFixed(2)}`},
      ${'pcaf_portfolio'}, ${'pcaf_aggregate'}
    )
    RETURNING id
  `) as Array<{ id: string }>

  return {
    ok: true,
    activity_data_id: firstRow(inserted, 'INSERT INTO activity_data (PCAF)').id,
    asset_count: rows.length,
    total_financed_emissions: total,
    weighted_data_quality: weightedDq,
  }
}
