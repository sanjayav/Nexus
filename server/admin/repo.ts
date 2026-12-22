/**
 * Organisation administration queries: API keys and SCIM tokens (control
 * plane), and the GDPR data-portability export (control plane for users and
 * the audit log, the region database for tenant data). Typed rows only; no
 * request objects. Secrets are stored as SHA-256 hashes and never selected.
 */
import type { Sql } from '../platform/db.js'
import { firstRow } from '../platform/pgSql.js'

// ── API keys (/api/admin/api-keys) ──────────────────────────────────────────

export interface ApiKeyRow {
  id: string
  name: string
  prefix: string
  scopes: unknown
  expires_at: string | null
  last_used_at: string | null
  is_active: boolean
  created_at: string
}

export async function listApiKeys(sql: Sql, orgId: string): Promise<ApiKeyRow[]> {
  return (await sql`
    SELECT id, name, prefix, scopes, expires_at, last_used_at, is_active, created_at
    FROM api_keys
    WHERE org_id = ${orgId}
    ORDER BY created_at DESC
  `) as ApiKeyRow[]
}

export async function insertApiKey(
  sql: Sql,
  k: {
    orgId: string
    name: string
    tokenHash: string
    prefix: string
    scopes: readonly string[]
    createdBy: string | null
    expiresAt: string | null
  },
): Promise<ApiKeyRow> {
  const rows = (await sql`
    INSERT INTO api_keys (org_id, name, token_hash, prefix, scopes, created_by, expires_at)
    VALUES (${k.orgId}, ${k.name}, ${k.tokenHash}, ${k.prefix}, ${JSON.stringify(k.scopes)}::jsonb, ${k.createdBy}, ${k.expiresAt})
    RETURNING id, name, prefix, scopes, expires_at, last_used_at, is_active, created_at
  `) as ApiKeyRow[]
  return firstRow(rows, 'INSERT INTO api_keys')
}

export async function deactivateApiKey(sql: Sql, orgId: string, id: string): Promise<void> {
  await sql`UPDATE api_keys SET is_active = false WHERE id = ${id} AND org_id = ${orgId}`
}

// ── SCIM tokens (/api/admin/scim-tokens) ────────────────────────────────────

export interface ScimTokenRow {
  id: string
  prefix: string
  default_role_slug: string
  is_active: boolean
  created_at: string
  last_used_at: string | null
}

export async function listScimTokens(sql: Sql, orgId: string): Promise<ScimTokenRow[]> {
  return (await sql`
    SELECT id, prefix, default_role_slug, is_active, created_at, last_used_at
    FROM scim_tokens
    WHERE org_id = ${orgId}
    ORDER BY created_at DESC
  `) as ScimTokenRow[]
}

/** True when the organisation has a role with this slug. */
export async function orgRoleExists(sql: Sql, orgId: string, slug: string): Promise<boolean> {
  const rows = (await sql`SELECT id FROM roles WHERE org_id = ${orgId} AND slug = ${slug} LIMIT 1`) as Array<{
    id: string
  }>
  return rows.length > 0
}

export async function insertScimToken(
  sql: Sql,
  t: {
    orgId: string
    tokenHash: string
    prefix: string
    defaultRoleSlug: string
    createdBy: string
  },
): Promise<ScimTokenRow> {
  const rows = (await sql`
    INSERT INTO scim_tokens (org_id, token_hash, prefix, default_role_slug, created_by)
    VALUES (${t.orgId}, ${t.tokenHash}, ${t.prefix}, ${t.defaultRoleSlug}, ${t.createdBy})
    RETURNING id, prefix, default_role_slug, is_active, created_at, last_used_at
  `) as ScimTokenRow[]
  return firstRow(rows, 'INSERT INTO scim_tokens')
}

export async function deactivateScimToken(sql: Sql, orgId: string, id: string): Promise<void> {
  await sql`UPDATE scim_tokens SET is_active = false WHERE id = ${id} AND org_id = ${orgId}`
}

// ── Data-portability export (/api/admin/export) ─────────────────────────────

export interface ExportOrgRow {
  id: string
  name: string
  slug: string
  industry: string | null
  country: string | null
  region: string | null
  created_at: string
}

export async function exportOrganisation(db: Sql, orgId: string): Promise<ExportOrgRow | undefined> {
  const rows =
    (await db`SELECT id, name, slug, industry, country, region, created_at FROM organisations WHERE id = ${orgId}`) as ExportOrgRow[]
  return rows.at(0)
}

/**
 * One exported table: its file name, the database it lives in and the query.
 * `db` is the control plane (users, audit log), `sql` the region database.
 * Authentication material (password hashes, MFA secrets, token hashes) is never selected.
 */
export interface ExportTable {
  name: string
  read: (dbs: { db: Sql; sql: Sql }, orgId: string, cap: number) => Promise<unknown[]>
}

export const EXPORT_TABLES: readonly ExportTable[] = [
  {
    // NO password_hash, NO MFA secrets.
    name: 'users',
    read: ({ db }, orgId, cap) => db`
      SELECT u.id, u.email, u.name, u.is_active, u.scim_managed, u.external_id, u.preferred_framework_id, u.created_at
      FROM users u
      JOIN user_roles ur ON ur.user_id = u.id
      JOIN roles r ON r.id = ur.role_id
      WHERE r.org_id = ${orgId}
      GROUP BY u.id
      LIMIT ${cap}
    `,
  },
  {
    name: 'facilities',
    read: ({ sql }, orgId, cap) => sql`
      SELECT id, name, code, location, country, type, latitude, longitude,
             production_volume, is_active, created_at
      FROM facilities WHERE org_id = ${orgId} LIMIT ${cap}
    `,
  },
  {
    name: 'activity_data',
    read: ({ sql }, orgId, cap) => sql`
      SELECT id, facility_id, source_id, period_year, period_month, scope, category, subcategory, fuel_type,
             activity_value, activity_unit, emission_factor, ef_source, ef_unit,
             co2e_tonnes, co2, ch4, n2o, status, submitted_by, approved_by,
             submitted_at, approved_at, notes, source_calculator_id, source_method_id, created_at
      FROM activity_data WHERE org_id = ${orgId} LIMIT ${cap}
    `,
  },
  {
    name: 'question_assignments',
    read: ({ sql }, orgId, cap) => sql`
      SELECT id, framework_id, questionnaire_item_id, gri_code, line_item, unit,
             entity_id, assignee_email, assignee_name, entry_modes, used_mode,
             due_date, status, value, comment, evidence_ids, response_type,
             narrative_body, period_id, disclosure_position, assigned_by,
             assigned_at, last_updated
      FROM question_assignments WHERE org_id = ${orgId} LIMIT ${cap}
    `,
  },
  {
    // data_value has no evidence_ids / source_type / updated_at columns and
    // legacy rows have org_id NULL, so ownership uses the shared predicate
    // (server/tenancy/tenancy.ts). Field names kept for consumers:
    //   evidence_ids ← evidence rows of the value, source_type ← entry_mode,
    //   updated_at   ← latest lifecycle timestamp.
    name: 'data_values',
    read: ({ sql }, orgId, cap) => sql`
      SELECT dv.id, dv.questionnaire_item_id, dv.reporting_year_id, ry.year AS reporting_year,
             dv.facility_id, dv.scope_key, dv.value, dv.unit,
             dv.entry_mode, dv.entry_mode AS source_type, dv.status, dv.comment,
             dv.formula, dv.computed_value, dv.derived_from, dv.is_overridden, dv.value_hash,
             COALESCE((SELECT json_agg(e.id ORDER BY e.uploaded_at) FROM evidence e WHERE e.data_value_id = dv.id), '[]'::json) AS evidence_ids,
             dv.entered_by, dv.entered_at, dv.submitted_at, dv.reviewed_by, dv.reviewed_at,
             dv.approved_by, dv.approved_at, dv.created_at,
             GREATEST(dv.created_at, dv.entered_at, dv.submitted_at, dv.reviewed_at, dv.approved_at) AS updated_at
      FROM data_value dv
      LEFT JOIN users eu ON eu.id = dv.entered_by
      LEFT JOIN reporting_year ry ON ry.id = dv.reporting_year_id
      WHERE COALESCE((to_jsonb(dv) ->> 'org_id')::uuid, eu.org_id, ry.organisation_id) = ${orgId}
      ORDER BY dv.created_at
      LIMIT ${cap}
    `,
  },
  {
    name: 'workflow_tasks',
    read: ({ sql }, orgId, cap) => sql`
      SELECT id, type, title, description, status, facility_id, data_type, period,
             priority, assigned_to, assigned_by, submitted_by, due_date,
             completed_at, comments, created_at
      FROM workflow_tasks WHERE org_id = ${orgId} LIMIT ${cap}
    `,
  },
  {
    name: 'audit_log',
    read: ({ db }, orgId, cap) => db`
      SELECT * FROM audit_log WHERE org_id = ${orgId} LIMIT ${cap}
    `,
  },
  {
    name: 'notifications',
    read: ({ sql }, orgId, cap) => sql`
      SELECT id, recipient_user_id, recipient_email, kind, subject, body, route,
             related_assignment_id, read_at, email_sent_at, created_at
      FROM notifications WHERE org_id = ${orgId} LIMIT ${cap}
    `,
  },
  {
    // report_artifacts metadata, NOT pdf_content.
    name: 'reports',
    read: ({ sql }, orgId, cap) => sql`
      SELECT id, period_id, framework_id, version, pdf_sha256, pdf_size, page_count,
             is_draft, assurance_request_id, anchor_tip_hash, anchor_calendar_url,
             anchored_at, verification_token, published_by, published_at, metadata
      FROM report_artifacts WHERE org_id = ${orgId} LIMIT ${cap}
    `,
  },
  {
    // Emission factors referenced by the organisation's activity data.
    name: 'emission_factors_used',
    read: ({ sql }, orgId, cap) => sql`
      SELECT DISTINCT ef.id, ef.scope, ef.category, ef.subcategory,
             ef.fuel_or_activity, ef.region, ef.unit, ef.co2e_per_unit,
             ef.source, ef.source_version, ef.notes
      FROM emission_factors ef
      WHERE ef.fuel_or_activity IN (
        SELECT DISTINCT fuel_type FROM activity_data WHERE org_id = ${orgId} AND fuel_type IS NOT NULL
      )
      LIMIT ${cap}
    `,
  },
  {
    // data_value × questionnaire_item.
    name: 'disclosures',
    read: ({ sql }, orgId, cap) => sql`
      SELECT dv.id AS data_value_id, dv.value, dv.unit, dv.entry_mode AS source_type, dv.status,
             ry.year AS reporting_year,
             qi.id AS questionnaire_item_id, qi.framework_id, qi.gri_code,
             qi.line_item, to_jsonb(qi) ->> 'line_item_zh' AS line_item_zh,
             qi.section, qi.subsection, qi.reporting_scope,
             dv.created_at,
             GREATEST(dv.created_at, dv.entered_at, dv.submitted_at, dv.reviewed_at, dv.approved_at) AS updated_at
      FROM data_value dv
      JOIN questionnaire_item qi ON qi.id = dv.questionnaire_item_id
      LEFT JOIN users eu ON eu.id = dv.entered_by
      LEFT JOIN reporting_year ry ON ry.id = dv.reporting_year_id
      WHERE COALESCE((to_jsonb(dv) ->> 'org_id')::uuid, eu.org_id, ry.organisation_id) = ${orgId}
      ORDER BY qi.framework_id, qi.gri_code
      LIMIT ${cap}
    `,
  },
]
