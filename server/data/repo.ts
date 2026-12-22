/**
 * Data-hub queries on the organisation's region database: activity data,
 * facilities, the emission-factor library, XBRL footnotes and concept
 * mappings. Typed rows only; no request objects. Every tenant query is
 * filtered on the organisation passed in.
 */
import type { Sql } from '../platform/db.js'
import type { RankableFactor } from './efCnFactors.js'

// ── Facilities ──────────────────────────────────────────────────────────────

/** Facilities of the organisation, active first. */
export async function listFacilities(sql: Sql, orgId: string): Promise<Array<Record<string, unknown>>> {
  return sql`
    SELECT id, name, code, location, country, type, latitude, longitude,
           production_volume, is_active, created_at
    FROM facilities
    WHERE org_id = ${orgId}
    ORDER BY is_active DESC, name ASC
  `
}

export async function facilityExists(sql: Sql, orgId: string, facilityId: string): Promise<boolean> {
  const rows = (await sql`SELECT id FROM facilities WHERE id = ${facilityId} AND org_id = ${orgId}`) as Array<{
    id: string
  }>
  return rows.length > 0
}

// ── Activity data ───────────────────────────────────────────────────────────

export interface ActivityFilter {
  facilityId?: string
  scope?: number
  periodYear?: number
  periodMonth?: number
  status?: string
  limit: number
}

/** Activity rows of the organisation, newest first, with optional filters. */
export async function listActivityData(
  sql: Sql,
  orgId: string,
  f: ActivityFilter,
): Promise<Array<Record<string, unknown>>> {
  return sql`
    SELECT a.id, a.facility_id, fa.name AS facility_name, a.source_id,
           a.period_year, a.period_month, a.scope, a.category, a.subcategory,
           a.fuel_type, a.activity_value, a.activity_unit,
           a.emission_factor, a.ef_source, a.ef_unit,
           a.co2e_tonnes, a.co2, a.ch4, a.n2o, a.status,
           a.submitted_by, a.approved_by, a.submitted_at, a.approved_at,
           a.notes, a.source_calculator_id, a.source_method_id, a.created_at
    FROM activity_data a
    LEFT JOIN facilities fa ON fa.id = a.facility_id
    WHERE a.org_id = ${orgId}
      AND (${f.facilityId ?? null}::uuid IS NULL OR a.facility_id = ${f.facilityId ?? null}::uuid)
      AND (${f.scope ?? null}::int  IS NULL OR a.scope = ${f.scope ?? null}::int)
      AND (${f.periodYear ?? null}::int  IS NULL OR a.period_year = ${f.periodYear ?? null}::int)
      AND (${f.periodMonth ?? null}::int  IS NULL OR a.period_month = ${f.periodMonth ?? null}::int)
      AND (${f.status ?? null}::text IS NULL OR a.status = ${f.status ?? null}::text)
    ORDER BY a.created_at DESC
    LIMIT ${f.limit}
  `
}

export interface NewActivity {
  facilityId: string
  periodYear: number
  periodMonth: number
  scope: number
  category: string
  subcategory: string | null
  fuelType: string | null
  activityValue: number
  activityUnit: string
  emissionFactor: number | null
  efSource: string | null
  co2eTonnes: number
  co2: number
  ch4: number
  n2o: number
  submittedBy: string
  notes: string | null
  sourceCalculatorId: string | null
  sourceMethodId: string | null
}

/** Inserts a draft activity row (calculator save); returns the stored row. */
export async function insertDraftActivity(
  sql: Sql,
  orgId: string,
  a: NewActivity,
): Promise<Record<string, unknown> | undefined> {
  const rows = (await sql`
    INSERT INTO activity_data
      (org_id, facility_id, period_year, period_month, scope,
       category, subcategory, fuel_type,
       activity_value, activity_unit, emission_factor, ef_source,
       co2e_tonnes, co2, ch4, n2o,
       status, submitted_by, submitted_at, notes,
       source_calculator_id, source_method_id)
    VALUES
      (${orgId}, ${a.facilityId}, ${a.periodYear}, ${a.periodMonth}, ${a.scope},
       ${a.category}, ${a.subcategory}, ${a.fuelType},
       ${a.activityValue}, ${a.activityUnit}, ${a.emissionFactor}, ${a.efSource},
       ${a.co2eTonnes}, ${a.co2}, ${a.ch4}, ${a.n2o},
       'draft', ${a.submittedBy}, now(), ${a.notes},
       ${a.sourceCalculatorId}, ${a.sourceMethodId})
    RETURNING id, facility_id, period_year, period_month, scope,
              category, subcategory, fuel_type,
              activity_value, activity_unit, emission_factor, ef_source, ef_unit,
              co2e_tonnes, co2, ch4, n2o, status, submitted_by, approved_by,
              submitted_at, approved_at, notes,
              source_calculator_id, source_method_id, created_at
  `) as Array<Record<string, unknown>>
  return rows.at(0)
}

// ── Emission-factor library ─────────────────────────────────────────────────

export interface FactorFilter {
  scope?: number
  category?: string
  region?: string
  source?: string
  includeInactive: boolean
}

/** The global library plus the organisation's own factors. */
export async function listEmissionFactors(sql: Sql, orgId: string, f: FactorFilter): Promise<RankableFactor[]> {
  return (await sql`
    SELECT id, scope, category, subcategory, fuel_or_activity, region, unit,
           co2e_per_unit, co2_per_unit, ch4_per_unit, n2o_per_unit,
           source, source_version, valid_from, valid_to, notes,
           COALESCE(is_active, true) AS is_active, created_at,
           org_id, (org_id IS NULL) AS is_global
    FROM emission_factors
    WHERE (${f.scope ?? null}::int IS NULL OR scope = ${f.scope ?? null}::int)
      AND (${f.category ?? null}::text IS NULL OR category = ${f.category ?? null}::text)
      AND (${f.region ?? null}::text IS NULL OR region = ${f.region ?? null}::text)
      AND (${f.source ?? null}::text IS NULL OR source = ${f.source ?? null}::text)
      AND (${f.includeInactive}::boolean OR COALESCE(is_active, true) = true)
      AND (org_id IS NULL OR org_id = ${orgId})
    ORDER BY scope, category, fuel_or_activity, region, valid_from DESC
  `) as unknown as RankableFactor[]
}

export interface FactorValues {
  scope: number
  category: string
  subcategory: string | null
  fuel: string
  region: string
  unit: string
  co2e: number
  co2: number | null
  ch4: number | null
  n2o: number | null
  source: string
  sver: string | null
  vfrom: string
  vto: string | null
  notes: string | null
}

/**
 * Upserts a factor: `orgId` null writes the shared global library, otherwise
 * the tenant's own row. Returns the row id.
 */
export async function upsertEmissionFactor(
  sql: Sql,
  orgId: string | null,
  v: FactorValues,
): Promise<string | undefined> {
  const rows = (
    orgId === null
      ? await sql`
        INSERT INTO emission_factors
          (org_id, scope, category, subcategory, fuel_or_activity, region, unit,
           co2e_per_unit, co2_per_unit, ch4_per_unit, n2o_per_unit,
           source, source_version, valid_from, valid_to, notes)
        VALUES
          (NULL, ${v.scope}, ${v.category}, ${v.subcategory}, ${v.fuel}, ${v.region}, ${v.unit},
           ${v.co2e}, ${v.co2}, ${v.ch4}, ${v.n2o},
           ${v.source}, ${v.sver}, ${v.vfrom}, ${v.vto}, ${v.notes})
        ON CONFLICT (scope, category, fuel_or_activity, region, source, source_version, valid_from) WHERE org_id IS NULL
        DO UPDATE SET
          subcategory = EXCLUDED.subcategory, unit = EXCLUDED.unit,
          co2e_per_unit = EXCLUDED.co2e_per_unit, co2_per_unit = EXCLUDED.co2_per_unit,
          ch4_per_unit = EXCLUDED.ch4_per_unit, n2o_per_unit = EXCLUDED.n2o_per_unit,
          valid_to = EXCLUDED.valid_to, notes = EXCLUDED.notes
        RETURNING id`
      : await sql`
        INSERT INTO emission_factors
          (org_id, scope, category, subcategory, fuel_or_activity, region, unit,
           co2e_per_unit, co2_per_unit, ch4_per_unit, n2o_per_unit,
           source, source_version, valid_from, valid_to, notes)
        VALUES
          (${orgId}, ${v.scope}, ${v.category}, ${v.subcategory}, ${v.fuel}, ${v.region}, ${v.unit},
           ${v.co2e}, ${v.co2}, ${v.ch4}, ${v.n2o},
           ${v.source}, ${v.sver}, ${v.vfrom}, ${v.vto}, ${v.notes})
        ON CONFLICT (org_id, scope, category, fuel_or_activity, region, source, source_version, valid_from) WHERE org_id IS NOT NULL
        DO UPDATE SET
          subcategory = EXCLUDED.subcategory, unit = EXCLUDED.unit,
          co2e_per_unit = EXCLUDED.co2e_per_unit, co2_per_unit = EXCLUDED.co2_per_unit,
          ch4_per_unit = EXCLUDED.ch4_per_unit, n2o_per_unit = EXCLUDED.n2o_per_unit,
          valid_to = EXCLUDED.valid_to, notes = EXCLUDED.notes
        RETURNING id`
  ) as Array<{ id: string }>
  return rows.at(0)?.id
}

/**
 * Owner of a factor visible to the organisation: `{ orgId: null }` for the
 * global library, `{ orgId }` for the tenant's own row, undefined otherwise.
 */
export async function emissionFactorOwner(
  sql: Sql,
  orgId: string,
  id: string,
): Promise<{ orgId: string | null } | undefined> {
  const rows = (await sql`
    SELECT org_id FROM emission_factors WHERE id = ${id} AND (org_id IS NULL OR org_id = ${orgId})
  `) as Array<{ org_id: string | null }>
  const row = rows.at(0)
  return row && { orgId: row.org_id }
}

/** Soft delete (historical activity data may reference the row). False when nothing active matched. */
export async function deactivateEmissionFactor(
  sql: Sql,
  id: string,
  owner: { orgId: string | null },
): Promise<boolean> {
  const rows = (
    owner.orgId === null
      ? await sql`
        UPDATE emission_factors SET is_active = false
        WHERE id = ${id} AND org_id IS NULL AND COALESCE(is_active, true) = true
        RETURNING id`
      : await sql`
        UPDATE emission_factors SET is_active = false
        WHERE id = ${id} AND org_id = ${owner.orgId} AND COALESCE(is_active, true) = true
        RETURNING id`
  ) as Array<{ id: string }>
  return rows.length > 0
}

// ── XBRL footnotes ──────────────────────────────────────────────────────────

export interface FootnoteRow {
  id: string
  data_value_id: string
  footnote_text: string
  created_by: string | null
  created_at: string
  author_name?: string | null
}

/** Footnotes of a data value (ownership is checked by the caller). */
export async function listFootnotes(sql: Sql, dataValueId: string): Promise<FootnoteRow[]> {
  return (await sql`
    SELECT f.id, f.data_value_id, f.footnote_text, f.created_by, f.created_at,
           u.name AS author_name
    FROM xbrl_footnotes f
    LEFT JOIN users u ON u.id = f.created_by
    WHERE f.data_value_id = ${dataValueId}
    ORDER BY f.created_at ASC
  `) as FootnoteRow[]
}

export async function insertFootnote(
  sql: Sql,
  f: { dataValueId: string; text: string; createdBy: string },
): Promise<FootnoteRow | undefined> {
  const rows = (await sql`
    INSERT INTO xbrl_footnotes (data_value_id, footnote_text, created_by)
    VALUES (${f.dataValueId}, ${f.text}, ${f.createdBy})
    RETURNING id, data_value_id, footnote_text, created_by, created_at
  `) as FootnoteRow[]
  return rows.at(0)
}

/**
 * Author-only delete, creator and organisation scope checked in one
 * statement. Returns the deleted id, or undefined when nothing matched.
 */
export async function deleteOwnFootnote(
  sql: Sql,
  orgId: string,
  id: string,
  authorId: string,
): Promise<string | undefined> {
  const rows = (await sql`
    DELETE FROM xbrl_footnotes f
    WHERE f.id = ${id}
      AND f.created_by = ${authorId}
      AND EXISTS (
        SELECT 1
        FROM data_value dv
        LEFT JOIN users eu ON eu.id = dv.entered_by
        LEFT JOIN reporting_year ry ON ry.id = dv.reporting_year_id
        WHERE dv.id = f.data_value_id
          AND COALESCE((to_jsonb(dv) ->> 'org_id')::uuid, eu.org_id, ry.organisation_id) = ${orgId}
      )
    RETURNING f.id
  `) as Array<{ id: string }>
  return rows.at(0)?.id
}

// ── Concept mappings (global reference metadata) ────────────────────────────

/** Every framework mapping of one concept, with its questionnaire item. */
export async function conceptMappings(sql: Sql, conceptKey: string): Promise<Array<Record<string, unknown>>> {
  return sql`
    SELECT cm.id, cm.concept_key, cm.framework_id, cm.questionnaire_item_id,
           cm.unit_conversion,
           qi.gri_code, qi.line_item, qi.unit, qi.section,
           to_jsonb(qi) ->> 'line_item_zh' AS line_item_zh
    FROM concept_mappings cm
    LEFT JOIN questionnaire_item qi ON qi.id = cm.questionnaire_item_id
    WHERE cm.concept_key = ${conceptKey}
    ORDER BY cm.framework_id, qi.gri_code
  `
}

/** The concept a questionnaire item belongs to, if any. */
export async function conceptOfItem(sql: Sql, questionnaireItemId: string): Promise<string | undefined> {
  const rows = (await sql`
    SELECT concept_key FROM concept_mappings
    WHERE questionnaire_item_id = ${questionnaireItemId}
    LIMIT 1
  `) as Array<{ concept_key: string }>
  return rows.at(0)?.concept_key
}

/** concept_key with its framework count, for browsing what is mapped. */
export async function conceptSummary(sql: Sql): Promise<Array<{ concept_key: string; framework_count: number }>> {
  return (await sql`
    SELECT concept_key, COUNT(*)::int AS framework_count
    FROM concept_mappings
    GROUP BY concept_key
    ORDER BY concept_key
  `) as Array<{ concept_key: string; framework_count: number }>
}

/** Locks a data value against propagation; returns the updated flags. */
export async function overrideDataValue(
  sql: Sql,
  dataValueId: string,
): Promise<{ id: string; is_overridden: boolean; derived_from: string | null } | undefined> {
  const rows = (await sql`
    UPDATE data_value
    SET is_overridden = true
    WHERE id = ${dataValueId}
    RETURNING id, is_overridden, derived_from
  `) as Array<{ id: string; is_overridden: boolean; derived_from: string | null }>
  return rows.at(0)
}

// ── Scope 3 calculator factors ──────────────────────────────────────────────

export interface CalculatorFactorRow extends RankableFactor {
  unit: string | null
  co2e_per_unit: string | number
  source_version: string | null
}

/** Active factors of one scope (optionally one category / region): the global library plus the organisation's own. */
export async function calculatorFactors(
  sql: Sql,
  orgId: string,
  f: { scope: number; category: string | null; region: string | null },
): Promise<CalculatorFactorRow[]> {
  return (await sql`
    SELECT scope, category, fuel_or_activity, region, unit, co2e_per_unit,
           source, source_version, valid_from, notes
    FROM emission_factors
    WHERE scope = ${f.scope}::int
      AND (${f.category}::text IS NULL OR category = ${f.category}::text)
      AND (${f.region}::text IS NULL OR region = ${f.region}::text)
      AND COALESCE(is_active, true) = true
      AND (org_id IS NULL OR org_id = ${orgId})
    ORDER BY scope, category, fuel_or_activity, region, valid_from DESC
  `) as CalculatorFactorRow[]
}
