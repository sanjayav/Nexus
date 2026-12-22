/** ERP connectors: CSV templates and imports, live OAuth / API-key connections and syncs. */
import { request } from '../../lib/http/client'

export interface ConnectorTemplate {
  id: string
  name: string
  source: 'sap_s4hana' | 'netsuite' | 'snowflake' | 'generic_csv'
  description: string | null
  scope: number | null
  category: string | null
  mapping: Record<string, string>
  required_columns: string[]
  optional_columns: string[]
  emission_factor_lookup: Record<string, unknown> | null
  is_system: boolean
  created_at: string
}

export interface ConnectorImportResult {
  ok: boolean
  importId: string
  total: number
  imported: number
  failed: number
  errors: Array<{ row: number; error: string }>
}

export interface ConnectorImportSummary {
  id: string
  template_id: string | null
  template_name: string | null
  template_source: string | null
  file_name: string
  rows_total: number
  rows_imported: number
  rows_failed: number
  status: 'pending' | 'processing' | 'complete' | 'failed'
  errors: Array<{ row: number; error: string }>
  imported_by: string | null
  imported_by_name: string | null
  created_at: string
}

// ── Live OAuth/API-key connector connections ─────────
export type ConnectorProvider =
  | 'sap_s4hana'
  | 'oracle_fusion'
  | 'netsuite'
  | 'workday'
  | 'salesforce'
  | 'snowflake'
  | 'aws'
  | 'gcp'
  | 'azure'
  | 'generic_rest'

export interface ConnectorAdapterInfo {
  id: ConnectorProvider
  name: string
  category: string
  description: string
  iconKey: string
  authType: 'oauth2' | 'api_key' | 'basic' | 'jwt'
  fieldMappings: Array<{ source: string; target: string; notes?: string }>
  defaultBaseUrl: string | null
  docsUrl: string | null
  apiKeyFields: Array<{
    label: string
    key: string
    secret: boolean
    description?: string
    placeholder?: string
  }> | null
  /** True when the server has the OAuth client_id/secret env vars set. */
  serverConfigured: boolean
  nameZh?: string | null
  descriptionZh?: string | null
}

export interface ConnectorConnectionRow {
  id: string
  provider: ConnectorProvider
  display_name: string
  auth_type: 'oauth2' | 'api_key' | 'basic' | 'jwt'
  base_url: string | null
  instance_url: string | null
  account_id: string | null
  scopes: string[]
  status: 'pending' | 'active' | 'error' | 'disabled'
  last_test_at: string | null
  last_test_result: { ok?: boolean; message?: string } | null
  last_sync_at: string | null
  last_sync_status: string | null
  last_sync_error: string | null
  config_json: Record<string, unknown>
  created_at: string
  updated_at: string
}

export interface ConnectorSyncRun {
  id: string
  started_at: string
  completed_at: string | null
  status: 'running' | 'complete' | 'failed' | 'cancelled'
  rows_fetched: number
  rows_imported: number
  rows_failed: number
  error: string | null
}

export interface ConnectorListResponse {
  connections: ConnectorConnectionRow[]
  adapters: ConnectorAdapterInfo[]
}

export interface ConnectorDetailResponse {
  connection: ConnectorConnectionRow
  runs: ConnectorSyncRun[]
}

export interface ConnectorSyncResult {
  runId: string
  rowsFetched: number
  rowsImported: number
  rowsFailed: number
  errors: Array<{ row: number | string; error: string }>
}

/** Matches the server's processing budget for a large CSV import. */
const IMPORT_TIMEOUT_MS = 5 * 60 * 1000
/** A sync pulls from the provider before it answers. */
const SYNC_TIMEOUT_MS = 2 * 60 * 1000

export const connectors = {
  templates: (params: { source?: string; scope?: number } = {}) =>
    request<ConnectorTemplate[]>('/connectors/templates', { query: params }),
  /** Large files can take minutes server-side; `signal` lets the page stop waiting (the server job continues). */
  import: (
    data: {
      templateId: string
      fileName: string
      rows: Record<string, string>[]
      mappingOverride?: Record<string, string>
    },
    opts: { signal?: AbortSignal } = {},
  ) =>
    request<ConnectorImportResult>('/connectors/import', {
      method: 'POST',
      json: data,
      signal: opts.signal,
      timeoutMs: IMPORT_TIMEOUT_MS,
    }),
  imports: () => request<ConnectorImportSummary[]>('/connectors/imports'),
  // Live connector framework — OAuth + API-key adapters.
  list: () => request<ConnectorListResponse>('/connectors/connections'),
  get: (id: string) => request<ConnectorDetailResponse>(`/connectors/connections/${encodeURIComponent(id)}`),
  disconnect: (id: string) =>
    request<{ ok: true }>(`/connectors/connections/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  startOAuth: (provider: ConnectorProvider, baseUrl?: string) =>
    request<{ authorizationUrl: string; state: string; baseUrl: string | null }>('/connectors/oauth/start', {
      method: 'POST',
      json: { provider, baseUrl },
    }),
  sync: (
    connectionId: string,
    opts: { fromDate?: string; toDate?: string; providerOptions?: Record<string, unknown> } = {},
  ) =>
    request<ConnectorSyncResult>('/connectors/sync', {
      method: 'POST',
      json: { connectionId, ...opts },
      timeoutMs: SYNC_TIMEOUT_MS,
    }),
}
