/**
 * Green-power and carbon-credit ledger queries (region database):
 * energy_attribute_certificates (绿证 / 绿电交易 / I-REC / PPA) and
 * carbon_credits, plus the Scope 2 electricity total they are netted
 * against. Every query is filtered on the organisation passed in; deletes
 * are soft (is_active = false). Typed rows only; no request objects.
 */
import type { Sql } from '../platform/db.js'
import type { CertificateRow, CreditRow } from './greenLedger.js'

export type CertRecord = CertificateRow & Record<string, unknown> & { id: string }
export type CreditRecord = CreditRow & Record<string, unknown> & { id: string }

/** The columns a certificate is written with. */
export interface CertValues {
  instrument_type: string
  mwh: number
  period_start: string
  period_end: string
  certificate_id: string | null
  facility_id: string | null
  entity_id: string | null
  supplier: string | null
  energy_source: string | null
  province: string | null
  evidence_id: string | null
  notes: string | null
}

/** The columns a carbon credit is written with. */
export interface CreditValues {
  standard: string
  tco2e: number
  vintage: number | null
  registry_id: string | null
  project_name: string | null
  project_type: string | null
  retired: boolean
  retired_on: string | null
  reporting_year: number | null
  purpose: string | null
  evidence_id: string | null
  notes: string | null
}

/**
 * Scope 2 grid-electricity activity of the year in MWh (kWh / MWh / GWh rows);
 * null when there is none or the query fails.
 */
export async function purchasedElectricityMwh(sql: Sql, orgId: string, year: number): Promise<number | null> {
  try {
    const rows = (await sql`
      SELECT
        SUM(CASE WHEN lower(activity_unit) = 'kwh' THEN activity_value / 1000.0
                 WHEN lower(activity_unit) = 'mwh' THEN activity_value
                 WHEN lower(activity_unit) = 'gwh' THEN activity_value * 1000.0
                 ELSE 0 END) AS mwh,
        COUNT(*) FILTER (WHERE lower(activity_unit) IN ('kwh','mwh','gwh')) AS n
      FROM activity_data
      WHERE org_id = ${orgId} AND scope = 2 AND period_year = ${year}
        AND (category ILIKE '%electric%' OR category ILIKE '%grid%')
    `) as Array<{ mwh: string | number | null; n: string | number }>
    const row = rows.at(0)
    if (!row || Number(row.n) === 0) return null
    if (row.mwh == null) return null
    const n = typeof row.mwh === 'number' ? row.mwh : Number(row.mwh)
    return Number.isFinite(n) ? n : null
  } catch {
    return null
  }
}

// ── Certificates ────────────────────────────────────────────────────────────

/** Active certificates whose period overlaps the year, newest first. */
/** Sub-category of a market-based residual-mix electricity factor in emission_factors. */
export const RESIDUAL_MIX_SUBCATEGORY = 'grid_market_based'

/**
 * The organisation's own market-based residual-mix factor for a reporting
 * year, in kgCO2e/kWh (numerically tCO2e/MWh): the latest active row of its
 * emission-factor library valid in that year. Null when it has none.
 */
export async function orgResidualFactorKgPerKwh(sql: Sql, orgId: string, year: number): Promise<number | null> {
  const rows = (await sql`
    SELECT co2e_per_unit::text AS factor
      FROM emission_factors
     WHERE org_id = ${orgId} AND scope = 2 AND category = 'purchased_electricity'
       AND subcategory = ${RESIDUAL_MIX_SUBCATEGORY} AND is_active IS NOT FALSE
       AND lower(unit) IN ('kgco2e/kwh', 'kgco2/kwh', 'tco2e/mwh', 'tco2/mwh')
       AND valid_from <= make_date(${year}, 12, 31)
       AND (valid_to IS NULL OR valid_to >= make_date(${year}, 1, 1))
     ORDER BY valid_from DESC
     LIMIT 1
  `) as Array<{ factor: string }>
  const row = rows.at(0)
  if (!row) return null
  const n = Number(row.factor)
  return Number.isFinite(n) ? n : null
}

export async function listCertificates(sql: Sql, orgId: string, year: number): Promise<CertRecord[]> {
  return (await sql`
    SELECT id, instrument_type, mwh, period_start, period_end, certificate_id, facility_id,
           entity_id, supplier, energy_source, province, evidence_id, notes, created_at, updated_at
    FROM energy_attribute_certificates
    WHERE org_id = ${orgId} AND is_active = true
      AND period_start <= ${`${year}-12-31`}::date AND period_end >= ${`${year}-01-01`}::date
    ORDER BY period_start DESC, created_at DESC
  `) as CertRecord[]
}

/** The ledger-total inputs of the year's certificates. */
export async function certificateTotalsInput(sql: Sql, orgId: string, year: number): Promise<CertificateRow[]> {
  return (await sql`
    SELECT instrument_type, mwh, period_start, period_end FROM energy_attribute_certificates
    WHERE org_id = ${orgId} AND is_active = true
      AND period_start <= ${`${year}-12-31`}::date AND period_end >= ${`${year}-01-01`}::date
  `) as CertificateRow[]
}

export async function findCertificate(sql: Sql, orgId: string, id: string): Promise<CertRecord | undefined> {
  const rows = (await sql`
    SELECT id, instrument_type, mwh, period_start, period_end, certificate_id, facility_id,
           entity_id, supplier, energy_source, province, evidence_id, notes
    FROM energy_attribute_certificates WHERE id = ${id} AND org_id = ${orgId} AND is_active = true
  `) as CertRecord[]
  return rows.at(0)
}

export async function insertCertificate(
  sql: Sql,
  orgId: string,
  actor: string,
  v: CertValues,
): Promise<CertRecord | undefined> {
  const rows = (await sql`
    INSERT INTO energy_attribute_certificates
      (org_id, instrument_type, mwh, period_start, period_end, certificate_id, facility_id, entity_id,
       supplier, energy_source, province, evidence_id, notes, created_by, updated_by)
    VALUES
      (${orgId}, ${v.instrument_type}, ${v.mwh}, ${v.period_start}, ${v.period_end}, ${v.certificate_id},
       ${v.facility_id}, ${v.entity_id}, ${v.supplier}, ${v.energy_source},
       ${v.province}, ${v.evidence_id}, ${v.notes}, ${actor}, ${actor})
    RETURNING id, instrument_type, mwh, period_start, period_end, certificate_id, facility_id,
              entity_id, supplier, energy_source, province, evidence_id, notes, created_at, updated_at
  `) as CertRecord[]
  return rows.at(0)
}

export async function updateCertificate(
  sql: Sql,
  orgId: string,
  id: string,
  actor: string,
  v: CertValues,
): Promise<CertRecord | undefined> {
  const rows = (await sql`
    UPDATE energy_attribute_certificates SET
      instrument_type = ${v.instrument_type}, mwh = ${v.mwh},
      period_start = ${v.period_start}, period_end = ${v.period_end},
      certificate_id = ${v.certificate_id}, facility_id = ${v.facility_id},
      entity_id = ${v.entity_id}, supplier = ${v.supplier},
      energy_source = ${v.energy_source}, province = ${v.province},
      evidence_id = ${v.evidence_id}, notes = ${v.notes},
      updated_at = now(), updated_by = ${actor}
    WHERE id = ${id} AND org_id = ${orgId}
    RETURNING id, instrument_type, mwh, period_start, period_end, certificate_id, facility_id,
              entity_id, supplier, energy_source, province, evidence_id, notes, created_at, updated_at
  `) as CertRecord[]
  return rows.at(0)
}

// ── Carbon credits ──────────────────────────────────────────────────────────

/** Active credits counted in the year (by reporting year, retirement year, or still unassigned). */
export async function listCredits(sql: Sql, orgId: string, year: number): Promise<CreditRecord[]> {
  return (await sql`
    SELECT id, standard, tco2e, vintage, registry_id, project_name, project_type, retired,
           retired_on, reporting_year, purpose, evidence_id, notes, created_at, updated_at
    FROM carbon_credits
    WHERE org_id = ${orgId} AND is_active = true
      AND (reporting_year = ${year}
           OR (reporting_year IS NULL AND retired_on IS NOT NULL AND EXTRACT(YEAR FROM retired_on) = ${year})
           OR (reporting_year IS NULL AND retired_on IS NULL))
    ORDER BY COALESCE(retired_on, created_at::date) DESC
  `) as CreditRecord[]
}

/** The ledger-total inputs of every active credit. */
export async function creditTotalsInput(sql: Sql, orgId: string): Promise<CreditRow[]> {
  return (await sql`
    SELECT standard, tco2e, vintage, retired, retired_on, reporting_year FROM carbon_credits
    WHERE org_id = ${orgId} AND is_active = true
  `) as CreditRow[]
}

export async function findCredit(sql: Sql, orgId: string, id: string): Promise<CreditRecord | undefined> {
  const rows = (await sql`
    SELECT id, standard, tco2e, vintage, registry_id, project_name, project_type, retired,
           retired_on, reporting_year, purpose, evidence_id, notes
    FROM carbon_credits WHERE id = ${id} AND org_id = ${orgId} AND is_active = true
  `) as CreditRecord[]
  return rows.at(0)
}

export async function insertCredit(
  sql: Sql,
  orgId: string,
  actor: string,
  v: CreditValues,
): Promise<CreditRecord | undefined> {
  const rows = (await sql`
    INSERT INTO carbon_credits
      (org_id, standard, tco2e, vintage, registry_id, project_name, project_type, retired, retired_on,
       reporting_year, purpose, evidence_id, notes, created_by, updated_by)
    VALUES
      (${orgId}, ${v.standard}, ${v.tco2e}, ${v.vintage}, ${v.registry_id},
       ${v.project_name}, ${v.project_type}, ${v.retired}, ${v.retired_on},
       ${v.reporting_year}, ${v.purpose}, ${v.evidence_id}, ${v.notes}, ${actor}, ${actor})
    RETURNING id, standard, tco2e, vintage, registry_id, project_name, project_type, retired,
              retired_on, reporting_year, purpose, evidence_id, notes, created_at, updated_at
  `) as CreditRecord[]
  return rows.at(0)
}

export async function updateCredit(
  sql: Sql,
  orgId: string,
  id: string,
  actor: string,
  v: CreditValues,
): Promise<CreditRecord | undefined> {
  const rows = (await sql`
    UPDATE carbon_credits SET
      standard = ${v.standard}, tco2e = ${v.tco2e}, vintage = ${v.vintage},
      registry_id = ${v.registry_id}, project_name = ${v.project_name},
      project_type = ${v.project_type}, retired = ${v.retired},
      retired_on = ${v.retired_on}, reporting_year = ${v.reporting_year},
      purpose = ${v.purpose}, evidence_id = ${v.evidence_id},
      notes = ${v.notes}, updated_at = now(), updated_by = ${actor}
    WHERE id = ${id} AND org_id = ${orgId}
    RETURNING id, standard, tco2e, vintage, registry_id, project_name, project_type, retired,
              retired_on, reporting_year, purpose, evidence_id, notes, created_at, updated_at
  `) as CreditRecord[]
  return rows.at(0)
}

// ── Soft delete ─────────────────────────────────────────────────────────────

/** Soft-deletes a certificate ('eac') or credit; false when nothing active matched. */
export async function deactivateLedgerEntry(
  sql: Sql,
  orgId: string,
  kind: 'eac' | 'credit',
  id: string,
  actor: string,
): Promise<boolean> {
  const rows = (
    kind === 'eac'
      ? await sql`
        UPDATE energy_attribute_certificates SET is_active = false, updated_at = now(), updated_by = ${actor}
        WHERE id = ${id} AND org_id = ${orgId} AND is_active = true RETURNING id
      `
      : await sql`
        UPDATE carbon_credits SET is_active = false, updated_at = now(), updated_by = ${actor}
        WHERE id = ${id} AND org_id = ${orgId} AND is_active = true RETURNING id
      `
  ) as Array<{ id: string }>
  return rows.length > 0
}
