/**
 * Connector queries: templates, file imports, live connections, sync runs and
 * the OAuth state (control plane). Region tables take the organisation's
 * region client; `oauth_state` takes the primary client. Typed rows only; no
 * request objects.
 */
import type { Sql } from '../platform/db.js'

// ── Templates and file imports ──────────────────────────────────────────────

export interface ConnectorTemplateRow {
  id: string
  name: string
  source: string
  description: string | null
  scope: number | null
  category: string | null
  mapping: Record<string, string>
  required_columns: string[]
  optional_columns: string[] | null
  emission_factor_lookup: Record<string, unknown> | null
  is_system: boolean
  created_at: string
}

/** The template catalogue, optionally filtered; sorted by source then name when unfiltered. */
export async function listTemplates(sql: Sql, f: { source?: string; scope?: number }): Promise<ConnectorTemplateRow[]> {
  const unfiltered = f.source === undefined && f.scope === undefined
  return (await sql`
    SELECT id, name, source, description, scope, category, mapping, required_columns, optional_columns, emission_factor_lookup, is_system, created_at
    FROM connector_templates
    WHERE (${f.source ?? null}::text IS NULL OR source = ${f.source ?? null})
      AND (${f.scope ?? null}::int IS NULL OR scope = ${f.scope ?? null})
    ORDER BY ${unfiltered ? sql.unsafe('source, name') : sql.unsafe('name')} ASC
  `) as ConnectorTemplateRow[]
}

export interface ImportTemplateRow {
  id: string
  name: string
  source: string
  scope: number | null
  category: string | null
  mapping: Record<string, string>
  required_columns: string[]
  emission_factor_lookup: Record<string, unknown> | null
}

export async function findImportTemplate(sql: Sql, templateId: string): Promise<ImportTemplateRow | undefined> {
  const rows = (await sql`
    SELECT id, name, source, scope, category, mapping, required_columns, emission_factor_lookup
    FROM connector_templates WHERE id = ${templateId} LIMIT 1
  `) as ImportTemplateRow[]
  return rows.at(0)
}

export interface ImportFacilityRow {
  id: string
  code: string | null
  country: string | null
}

export async function activeFacilityCodes(sql: Sql, orgId: string): Promise<ImportFacilityRow[]> {
  return (await sql`
    SELECT id, code, country FROM facilities WHERE org_id = ${orgId} AND is_active = true
  `) as ImportFacilityRow[]
}

/** Opens the import row (status 'processing'); returns its id. */
export async function startImport(
  sql: Sql,
  i: { orgId: string; templateId: string; fileName: string; rowsTotal: number; importedBy: string | null },
): Promise<string | undefined> {
  const rows = (await sql`
    INSERT INTO connector_imports (org_id, template_id, file_name, rows_total, status, imported_by)
    VALUES (${i.orgId}, ${i.templateId}, ${i.fileName}, ${i.rowsTotal}, 'processing', ${i.importedBy})
    RETURNING id
  `) as Array<{ id: string }>
  return rows.at(0)?.id
}

/** `co2e_per_unit` is NUMERIC: node-postgres returns it as a string. */
export interface ImportEfRow {
  id: string
  co2e_per_unit: string | number
  source: string
  unit: string
}

/** Best emission factor for an imported row: the row's region before GLOBAL, newest first. */
export async function lookupImportFactor(
  sql: Sql,
  l: { scope: number; orgId: string; region: string; category: string; fuelOrActivity: string },
): Promise<ImportEfRow | undefined> {
  const rows = (await sql`
    SELECT id, co2e_per_unit, source, unit FROM emission_factors
    WHERE scope = ${l.scope}
      AND (org_id IS NULL OR org_id = ${l.orgId})
      AND COALESCE(is_active, true) = true
      AND (region = ${l.region} OR region = 'GLOBAL')
      AND (category = ${l.category} OR category ILIKE ${'%' + l.category + '%'})
      AND (fuel_or_activity ILIKE ${'%' + l.fuelOrActivity + '%'})
    ORDER BY (region = ${l.region}) DESC, valid_from DESC
    LIMIT 1
  `) as ImportEfRow[]
  return rows.at(0)
}

export interface ImportedActivity {
  orgId: string
  facilityId: string | null
  periodYear: number
  periodMonth: number
  scope: number
  category: string | null
  subcategory: string | null
  fuelType: string | null
  activityValue: number
  activityUnit: string | null
  emissionFactor: number | null
  efSource: string | null
  co2eTonnes: number
  submittedBy: string | null
  notes: string | null
}

/** One imported row as a draft activity_data row. */
export async function insertImportedActivity(sql: Sql, r: ImportedActivity): Promise<void> {
  await sql`
    INSERT INTO activity_data
      (org_id, facility_id, period_year, period_month, scope, category, subcategory, fuel_type,
       activity_value, activity_unit, emission_factor, ef_source, co2e_tonnes, status, submitted_by, notes)
    VALUES
      (${r.orgId}, ${r.facilityId}, ${r.periodYear}, ${r.periodMonth}, ${r.scope}, ${r.category}, ${r.subcategory}, ${r.fuelType},
       ${r.activityValue}, ${r.activityUnit}, ${r.emissionFactor}, ${r.efSource}, ${r.co2eTonnes}, 'draft', ${r.submittedBy}, ${r.notes})
  `
}

export async function finishImport(
  sql: Sql,
  f: { importId: string; orgId: string; imported: number; failed: number; status: string; errors: unknown[] },
): Promise<void> {
  await sql`
    UPDATE connector_imports
    SET rows_imported = ${f.imported}, rows_failed = ${f.failed},
        status = ${f.status}, errors = ${JSON.stringify(f.errors)}::jsonb
    WHERE id = ${f.importId} AND org_id = ${f.orgId}
  `
}

/** The organisation's last 100 file imports. */
export async function listImports(sql: Sql, orgId: string): Promise<Array<Record<string, unknown>>> {
  return sql`
    SELECT ci.id, ci.template_id, ct.name AS template_name, ct.source AS template_source,
           ci.file_name, ci.rows_total, ci.rows_imported, ci.rows_failed,
           ci.status, ci.errors, ci.imported_by, u.name AS imported_by_name,
           ci.created_at
    FROM connector_imports ci
    LEFT JOIN connector_templates ct ON ct.id = ci.template_id
    LEFT JOIN users u ON u.id = ci.imported_by
    WHERE ci.org_id = ${orgId}
    ORDER BY ci.created_at DESC
    LIMIT 100
  `
}

// ── Live connections ────────────────────────────────────────────────────────

/** Connection metadata without any credential column. */
export type ConnectionSummaryRow = Record<string, unknown> & { id: string }

export async function listConnections(sql: Sql, orgId: string): Promise<ConnectionSummaryRow[]> {
  return (await sql`
    SELECT id, provider, display_name, auth_type, base_url, instance_url, account_id,
           scopes, status, last_test_at, last_test_result,
           last_sync_at, last_sync_status, last_sync_error,
           config_json, created_at, updated_at
    FROM connector_connections
    WHERE org_id = ${orgId}
    ORDER BY created_at DESC
  `) as ConnectionSummaryRow[]
}

export async function findConnection(sql: Sql, orgId: string, id: string): Promise<ConnectionSummaryRow | undefined> {
  const rows = (await sql`
    SELECT id, provider, display_name, auth_type, base_url, instance_url, account_id,
           scopes, status, last_test_at, last_test_result,
           last_sync_at, last_sync_status, last_sync_error,
           config_json, created_at, updated_at
    FROM connector_connections
    WHERE id = ${id} AND org_id = ${orgId}
    LIMIT 1
  `) as ConnectionSummaryRow[]
  return rows.at(0)
}

/** The last 20 sync runs of a connection. */
export async function recentSyncRuns(
  sql: Sql,
  orgId: string,
  connectionId: string,
): Promise<Array<Record<string, unknown>>> {
  return sql`
    SELECT id, started_at, completed_at, status, rows_fetched, rows_imported, rows_failed, error
    FROM connector_sync_runs
    WHERE connection_id = ${connectionId} AND org_id = ${orgId}
    ORDER BY started_at DESC
    LIMIT 20
  `
}

/** Soft disconnect: status 'disabled' and the token columns cleared. False when no such connection. */
export async function disableConnection(sql: Sql, orgId: string, id: string): Promise<boolean> {
  const rows = (await sql`
    UPDATE connector_connections
    SET status = 'disabled',
        oauth_access_token_enc = NULL,
        oauth_refresh_token_enc = NULL,
        oauth_expires_at = NULL,
        updated_at = now()
    WHERE id = ${id} AND org_id = ${orgId}
    RETURNING id
  `) as Array<{ id: string }>
  return rows.length > 0
}

export interface ConnectionSecretsRow {
  id: string
  org_id: string
  provider: string
  display_name: string
  auth_type: 'oauth2' | 'api_key' | 'basic' | 'jwt'
  credentials_enc: string
  oauth_access_token_enc: string | null
  oauth_refresh_token_enc: string | null
  oauth_expires_at: string | null
  base_url: string | null
  instance_url: string | null
  scopes: unknown
}

/** A connection with its encrypted credentials (for the sync endpoint only). */
export async function findConnectionWithSecrets(
  sql: Sql,
  orgId: string,
  id: string,
): Promise<ConnectionSecretsRow | undefined> {
  const rows = (await sql`
    SELECT id, org_id, provider, display_name, auth_type, credentials_enc,
           oauth_access_token_enc, oauth_refresh_token_enc, oauth_expires_at,
           base_url, instance_url, scopes
    FROM connector_connections
    WHERE id = ${id} AND org_id = ${orgId}
    LIMIT 1
  `) as ConnectionSecretsRow[]
  return rows.at(0)
}

// ── Sync runs ───────────────────────────────────────────────────────────────

/** Opens a 'running' sync run; returns its id. */
export async function startSyncRun(sql: Sql, orgId: string, connectionId: string): Promise<string | undefined> {
  const rows = (await sql`
    INSERT INTO connector_sync_runs (connection_id, org_id, status)
    VALUES (${connectionId}, ${orgId}, 'running')
    RETURNING id
  `) as Array<{ id: string }>
  return rows.at(0)?.id
}

/** Records a failed sync on the run and on the connection (safe message only). */
export async function failSync(sql: Sql, runId: string, connectionId: string, message: string): Promise<void> {
  await sql`
    UPDATE connector_sync_runs
    SET status = 'failed', completed_at = now(), error = ${message}, rows_fetched = 0, rows_imported = 0
    WHERE id = ${runId}
  `
  await sql`
    UPDATE connector_connections
    SET last_sync_at = now(), last_sync_status = 'failed', last_sync_error = ${message}, updated_at = now()
    WHERE id = ${connectionId}
  `
}

export interface SyncedActivity {
  orgId: string
  periodYear: number
  periodMonth: number | null
  scope: number
  category: string | null
  subcategory: string | null
  fuelType: string | null
  facilityCode: string | null
  activityValue: number
  activityUnit: string | null
  externalId: string
  notes: string
}

/** One synced row as a draft activity_data row; a replayed external id is ignored. */
export async function insertSyncedActivity(sql: Sql, r: SyncedActivity): Promise<void> {
  await sql`
    INSERT INTO activity_data (
      org_id, period_year, period_month, scope, category, subcategory,
      fuel_type, facility_id, activity_value, activity_unit, source,
      source_external_id, notes, status
    )
    VALUES (
      ${r.orgId}, ${r.periodYear}, ${r.periodMonth}, ${r.scope},
      ${r.category}, ${r.subcategory}, ${r.fuelType},
      (SELECT id FROM facilities WHERE org_id = ${r.orgId} AND code = ${r.facilityCode} LIMIT 1),
      ${r.activityValue}, ${r.activityUnit}, 'connector',
      ${r.externalId}, ${r.notes}, 'draft'
    )
    ON CONFLICT DO NOTHING
  `
}

/** Records a completed sync on the run and on the connection. */
export async function completeSync(
  sql: Sql,
  c: { runId: string; connectionId: string; fetched: number; imported: number; failed: number; errors: unknown[] },
): Promise<void> {
  await sql`
    UPDATE connector_sync_runs
    SET status = 'complete', completed_at = now(),
        rows_fetched = ${c.fetched}, rows_imported = ${c.imported}, rows_failed = ${c.failed},
        details = ${JSON.stringify({ errors: c.errors })}::jsonb
    WHERE id = ${c.runId}
  `
  await sql`
    UPDATE connector_connections
    SET last_sync_at = now(), last_sync_status = 'complete', last_sync_error = NULL, updated_at = now()
    WHERE id = ${c.connectionId}
  `
}

// ── OAuth (control plane) ───────────────────────────────────────────────────

/** Stores a single-use OAuth state for 10 minutes (expired states are purged first). */
export async function saveOAuthState(
  sql: Sql,
  s: { state: string; orgId: string; userId: string; provider: string; redirectUri: string },
): Promise<void> {
  await sql`DELETE FROM oauth_state WHERE expires_at < now()`
  await sql`
    INSERT INTO oauth_state (state, org_id, user_id, provider, redirect_uri, expires_at)
    VALUES (${s.state}, ${s.orgId}, ${s.userId}, ${s.provider}, ${s.redirectUri},
            now() + interval '10 minutes')
  `
}

export interface OAuthStateRow {
  state: string
  org_id: string
  user_id: string
  provider: string
  redirect_uri: string
  expires_at: string
}

export async function findOAuthState(sql: Sql, state: string, provider: string): Promise<OAuthStateRow | undefined> {
  const rows = (await sql`
    SELECT state, org_id, user_id, provider, redirect_uri, expires_at
    FROM oauth_state
    WHERE state = ${state} AND provider = ${provider}
    LIMIT 1
  `) as OAuthStateRow[]
  return rows.at(0)
}

export async function deleteOAuthState(sql: Sql, state: string): Promise<void> {
  await sql`DELETE FROM oauth_state WHERE state = ${state}`
}

/** The organisation's stored residency region (control plane); null when unset or unknown org. */
export async function orgRegionOf(sql: Sql, orgId: string): Promise<string | null> {
  const rows = (await sql`SELECT region FROM organisations WHERE id = ${orgId} LIMIT 1`) as Array<{
    region: string | null
  }>
  return rows.at(0)?.region ?? null
}

export interface OAuthConnectionUpsert {
  orgId: string
  provider: string
  displayName: string
  credentialsEnc: string
  accessEnc: string
  refreshEnc: string | null
  expiresAt: Date | null
  baseUrl: string | null
  instanceUrl: string | null
  scopes: readonly string[]
  createdBy: string
}

/** One live connection per (org, provider); a reconnect refreshes its tokens. Returns the connection id. */
export async function upsertOAuthConnection(sql: Sql, c: OAuthConnectionUpsert): Promise<string | undefined> {
  const rows = (await sql`
    INSERT INTO connector_connections (
      org_id, provider, display_name, auth_type, credentials_enc,
      oauth_access_token_enc, oauth_refresh_token_enc, oauth_expires_at,
      base_url, instance_url, scopes, status, created_by, updated_at
    ) VALUES (
      ${c.orgId}, ${c.provider}, ${c.displayName}, 'oauth2', ${c.credentialsEnc},
      ${c.accessEnc}, ${c.refreshEnc}, ${c.expiresAt},
      ${c.baseUrl}, ${c.instanceUrl},
      ${JSON.stringify(c.scopes)}::jsonb, 'active', ${c.createdBy}, now()
    )
    ON CONFLICT (org_id, provider, display_name) DO UPDATE SET
      oauth_access_token_enc = EXCLUDED.oauth_access_token_enc,
      oauth_refresh_token_enc = COALESCE(EXCLUDED.oauth_refresh_token_enc, connector_connections.oauth_refresh_token_enc),
      oauth_expires_at = EXCLUDED.oauth_expires_at,
      instance_url = COALESCE(EXCLUDED.instance_url, connector_connections.instance_url),
      status = 'active', updated_at = now()
    RETURNING id
  `) as Array<{ id: string }>
  return rows.at(0)?.id
}
