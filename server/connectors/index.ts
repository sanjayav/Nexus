/**
 * Live ERP connector framework — shared types.
 *
 * Each provider under ./providers/ implements ConnectorDefinition. The
 * registry in ./registry.ts exposes them as an array. Endpoints under
 * api/connectors/* iterate the registry to expose available providers,
 * initiate OAuth flows, test connections, and run syncs.
 *
 * Credentials are always passed in decrypted form via ConnectorConnection
 * — decryption happens at the endpoint boundary using server/platform/crypto.ts.
 * Never log decrypted credentials.
 */
import type { Sql } from '../platform/db.js'
import { log, describeError } from '../http/log.js'

export type AuthType = 'oauth2' | 'api_key' | 'basic' | 'jwt'

export type ConnectorCategory = 'ERP' | 'CRM' | 'HCM' | 'Data Warehouse' | 'Cloud' | 'Utilities' | 'IoT' | 'Regulatory'

export interface ConnectorOAuthConfig {
  /**
   * Provider's authorization endpoint (where the user logs in). May contain
   * `{base}`, replaced by the value of `baseUrlEnv` (tenant-specific hosts).
   */
  authorizationUrl: string
  /** Token exchange endpoint (code → access/refresh tokens); may contain `{base}`. */
  tokenUrl: string
  /**
   * Env var holding the customer's identity-service base URL (https, no
   * trailing slash) for providers without one global login host — Oracle
   * IDCS, Workday, SAP BTP. Without it the adapter is not connectable.
   */
  baseUrlEnv?: string
  /** Required scopes for the connector to function. */
  scopes: string[]
  /** Whether the provider issues a refresh_token (most do). */
  refreshable: boolean
  /** Env var that holds Nexus's OAuth client_id with this provider. */
  clientIdEnv: string
  /** Env var that holds the matching client_secret. */
  clientSecretEnv: string
}

export interface OAuthClient {
  clientId: string
  clientSecret: string
  authorizationUrl: string
  tokenUrl: string
}

type Env = Record<string, string | undefined>

/**
 * The OAuth client this deployment has for an adapter, or null when anything
 * is missing (client id/secret, or a valid https base URL where the endpoints
 * are tenant-specific). Only adapters with a client are offered "Connect".
 */
export function oauthClient(oauth: ConnectorOAuthConfig | undefined, env: Env = process.env): OAuthClient | null {
  if (!oauth) return null
  const clientId = env[oauth.clientIdEnv]?.trim()
  const clientSecret = env[oauth.clientSecretEnv]?.trim()
  if (!clientId || !clientSecret) return null
  let base = ''
  if (oauth.baseUrlEnv) {
    const raw = env[oauth.baseUrlEnv]?.trim().replace(/\/+$/, '') ?? ''
    let url: URL
    try {
      url = new URL(raw)
    } catch {
      return null
    }
    if (url.protocol !== 'https:' || url.search || url.hash || url.username || url.password) return null
    base = raw
  }
  const fill = (u: string) => u.replace('{base}', base)
  return { clientId, clientSecret, authorizationUrl: fill(oauth.authorizationUrl), tokenUrl: fill(oauth.tokenUrl) }
}

export interface ApiKeyField {
  /** Human label shown in the UI. */
  label: string
  /** Stored key inside the encrypted credentials JSON. */
  key: string
  /** Whether to mask the value in the UI (passwords, keys). */
  secret: boolean
  /** Simplified Chinese label. */
  labelZh?: string
  /** Optional description shown under the field. */
  description?: string
  /** Simplified Chinese description. */
  descriptionZh?: string
  /** Optional placeholder. */
  placeholder?: string
}

/**
 * Decrypted credentials passed to provider methods. Shape is per-provider:
 *  - OAuth providers: { accessToken, refreshToken?, expiresAt?, ... }
 *  - API-key providers: whatever keys the provider declared in apiKeyFields.
 */
export type DecryptedCredentials = Record<string, string | number | undefined>

export interface ConnectorConnection {
  id: string
  orgId: string
  provider: string
  displayName: string
  authType: AuthType
  baseUrl: string | null
  scopes: string[]
  /** Decrypted credentials — only populated inside endpoint handlers. */
  credentials: DecryptedCredentials
}

export interface SyncOptions {
  /** ISO date — inclusive lower bound. */
  fromDate?: string
  /** ISO date — inclusive upper bound. */
  toDate?: string
  /** External facility id → our facilities.id. Resolved by the endpoint
   *  before sync, so providers can map their raw IDs to ours. */
  facilityMapping?: Record<string, string>
  /** Provider-specific overrides (e.g. Snowflake's user SQL, Generic REST's
   *  GET path + JSON pointer). The endpoint passes these through verbatim. */
  providerOptions?: Record<string, unknown>
}

export interface SyncRow {
  /** Source row identifier for error reporting (defaults to row index). */
  rowId?: string
  periodYear: number
  periodMonth: number | null
  scope: 1 | 2 | 3
  category: string | null
  subcategory: string | null
  fuelType: string | null
  facilityCode: string | null
  activityValue: number
  activityUnit: string | null
  /** Raw extras we don't model but want to keep in `notes`. */
  notes?: string
}

export interface SyncResult {
  rowsFetched: number
  rowsImported: number
  rowsFailed: number
  errors: { row: number | string; error: string }[]
}

/**
 * Failure codes a connection test can report. Each has an `error.<code>`
 * entry in server/i18n/errors/data.ts so the UI can show it in the user's
 * language; `message` is a fixed English line, never exception text.
 */
export type ConnectorTestCode = 'connector_credentials_missing' | 'connector_http_error' | 'connector_test_failed'

export interface TestResult {
  ok: boolean
  /** Set when ok is false. */
  code?: ConnectorTestCode
  message: string
  /** Optional structured detail surfaced in the UI. */
  details?: Record<string, unknown>
}

export interface FieldMapping {
  /** External field name in the source system. */
  source: string
  /** Where it lands in our activity_data row. */
  target: string
  /** Brief explanation of any transformation. */
  notes?: string
  /** Simplified Chinese notes. */
  notesZh?: string
}

export interface ConnectorDefinition {
  id: string
  name: string
  /** Optional Simplified Chinese display name (e.g. 金蝶云·星空). */
  nameZh?: string
  category: ConnectorCategory
  description: string
  /** Optional Simplified Chinese description. */
  descriptionZh?: string
  /** SVG path/icon name used by the frontend ConnectorCard. */
  iconKey: string
  authType: AuthType
  oauth?: ConnectorOAuthConfig
  apiKeyFields?: ApiKeyField[]
  /** What we pull from this provider into activity_data. Shown read-only on
   *  the detail page so users know exactly what we're mapping. */
  fieldMappings: FieldMapping[]
  /** Default base URL (e.g. for Salesforce sandbox vs prod). Customers can
   *  override per-connection. */
  defaultBaseUrl?: string
  /** Optional documentation URL with provider-side setup steps. */
  docsUrl?: string
  /** Lightweight liveness check — should hit a /me or /whoami style endpoint. */
  testConnection: (connection: ConnectorConnection) => Promise<TestResult>
  /** Real data pull. Implementations should NOT write to the DB themselves —
   *  return SyncRow[] and let the sync endpoint persist into activity_data. */
  fetchData: (
    sql: Sql,
    connection: ConnectorConnection,
    opts: SyncOptions,
  ) => Promise<{ rows: SyncRow[]; result: SyncResult }>
}

/**
 * An error whose message is our own fixed text (missing configuration, a
 * provider HTTP status, an unparseable row). Only these messages may reach a
 * client or be stored on a sync run; anything else thrown inside an adapter
 * (network failures, TLS errors, crypto errors, provider bodies) is logged
 * and replaced by a generic line — see safeConnectorMessage().
 */
export class ConnectorError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConnectorError'
  }
}

/** Non-2xx from the provider. The response body is logged, never surfaced. */
export class ConnectorHttpError extends ConnectorError {
  readonly status: number
  constructor(status: number, label = 'HTTP') {
    super(`${label} ${status}`)
    this.name = 'ConnectorHttpError'
    this.status = status
  }
}

const GENERIC_CONNECTOR_MESSAGE = 'The provider could not be reached or returned an unexpected response.'
const GENERIC_ROW_MESSAGE = 'Row could not be parsed.'

/** Client-safe text for an adapter failure. Logs the original when it is not ours. */
export function safeConnectorMessage(err: unknown, context: { provider?: string; row?: string | number } = {}): string {
  if (err instanceof ConnectorError) return err.message
  log.warn('connector_error', { ...context, ...describeError(err) })
  return context.row !== undefined ? GENERIC_ROW_MESSAGE : GENERIC_CONNECTOR_MESSAGE
}

/** TestResult for a failed liveness check: a code plus safe text, the cause logged. */
export function testFailure(provider: string, err: unknown): TestResult {
  if (err instanceof ConnectorHttpError) {
    log.warn('connector_test_http_error', { provider, status: err.status })
    return { ok: false, code: 'connector_http_error', message: err.message, details: { status: err.status } }
  }
  return { ok: false, code: 'connector_test_failed', message: safeConnectorMessage(err, { provider }) }
}

/** TestResult for credentials or configuration that are not on the connection yet. */
export function credentialsMissing(message: string): TestResult {
  return { ok: false, code: 'connector_credentials_missing', message }
}

/** TestResult for a non-2xx liveness response. */
export function httpFailure(status: number, label = 'HTTP'): TestResult {
  return { ok: false, code: 'connector_http_error', message: `${label} ${status}`, details: { status } }
}

/**
 * Lightweight fetch wrapper for connector implementations. Always sets a
 * 30s timeout.
 */
export async function connectorFetch(url: string, init: RequestInit = {}, timeoutMs = 30_000): Promise<Response> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal })
    return res
  } finally {
    clearTimeout(t)
  }
}

/** GET/POST returning JSON; non-2xx throws ConnectorHttpError (status and host logged; the body is never read). */
export async function connectorJson<T = unknown>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await connectorFetch(url, init)
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined)
    log.warn('connector_http_error', { status: res.status, host: hostOf(url) })
    throw new ConnectorHttpError(res.status)
  }
  return res.json() as Promise<T>
}

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return 'invalid-url'
  }
}
