import i18next from 'i18next'
import { captureError } from './sentry'

const API_BASE = '/api'

/**
 * Typed error thrown by `request()` when the API returns a non-2xx response.
 *
 * `reason` is set to `'unconfigured'` when the backend returns 503 with a
 * body like `{ error: 'XXX_API_KEY not configured' }`. UI consumers should
 * check this flag and render an integration-gated message (e.g. "Ask an
 * admin to set ANTHROPIC_API_KEY") instead of a raw stack trace.
 */
export class ApiError extends Error {
  status: number
  reason?: 'unconfigured'
  body?: unknown
  constructor(message: string, status: number, opts: { reason?: 'unconfigured'; body?: unknown } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.reason = opts.reason
    this.body = opts.body
  }
}

/** True when the thrown error is an integration-not-configured 503. */
export function isUnconfiguredError(err: unknown): err is ApiError {
  return err instanceof ApiError && err.reason === 'unconfigured'
}

// NOTE: localStorage keys keep the `aeiforo_*` prefix for backwards compatibility.
// The product is rebranded to "Nexus", but renaming these keys would log every
// existing user out on first deploy. Brand change is display-only.
function getToken(): string | null {
  return localStorage.getItem('aeiforo_token')
}

export function setToken(token: string) {
  localStorage.setItem('aeiforo_token', token)
}

export function clearToken() {
  localStorage.removeItem('aeiforo_token')
}

/**
 * Wrap `fetch` with a 30s timeout and a single retry on transient network
 * errors (offline / DNS blip). Aborts after the timeout — callers see a
 * friendly "Request timed out" Error rather than a hanging promise. The
 * test suite mocks `fetch` via msw, so retry only triggers on the real
 * `TypeError: Failed to fetch` shape (mocked responses never throw that).
 */
async function fetchWithRetry(
  input: RequestInfo | URL,
  init: RequestInit = {},
  retries = 1,
): Promise<Response> {
  try {
    // `AbortSignal.timeout` lands a TimeoutError DOMException; supported in
    // node 20+ and all evergreen browsers we target.
    return await fetch(input, { ...init, signal: AbortSignal.timeout(30_000) })
  } catch (err) {
    if (
      retries > 0 &&
      err instanceof TypeError &&
      /fetch|network/i.test(err.message)
    ) {
      await new Promise(r => setTimeout(r, 500))
      return fetchWithRetry(input, init, retries - 1)
    }
    if (err instanceof DOMException && err.name === 'TimeoutError') {
      throw new Error('Request timed out after 30 seconds')
    }
    if (err instanceof TypeError && /fetch|network/i.test(err.message)) {
      throw new Error('Network error — check your connection')
    }
    throw err
  }
}

/**
 * BCP-47 tag for the current UI language, sent as `Accept-Language` on every
 * API request so server-rendered text (AI answers, anomaly headlines, emails,
 * notifications, regulatory calendar) follows the user's language. The
 * server resolves: users.locale → this header → org market default → en.
 */
export function currentLanguageTag(): string {
  let lng = ''
  try {
    lng = i18next.language || localStorage.getItem('aeiforo_lng') || ''
  } catch {
    lng = i18next.language || ''
  }
  if (lng.startsWith('zh')) return 'zh-CN'
  return 'en'
}

async function request<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const token = getToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Accept-Language': currentLanguageTag(),
    ...(opts.headers as Record<string, string> || {}),
  }
  if (token) headers['Authorization'] = `Bearer ${token}`

  const res = await fetchWithRetry(`${API_BASE}${path}`, { ...opts, headers })

  if (res.status === 401 && !path.startsWith('/auth/')) {
    // Stale session — demo-mode fallback leaves a user in localStorage without a
    // server-issued JWT. Clear and bounce to /login so the user can re-authenticate
    // against the live backend.
    localStorage.removeItem('aeiforo_token')
    localStorage.removeItem('aeiforo_auth_user')
    if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
      window.location.assign('/login?expired=1')
    }
    throw new Error('Session expired — please log in again')
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText })) as { error?: string }
    const message = body.error || `API error ${res.status}`
    // Detect "integration not configured" 503s so consumers can render a
    // specific call-to-action ("Ask your admin to set ANTHROPIC_API_KEY")
    // instead of a generic API failure. Match both explicit shapes and the
    // free-form "XXX_API_KEY not configured" pattern we use in api/ handlers.
    const isUnconfigured =
      res.status === 503 &&
      typeof body.error === 'string' &&
      (/not configured/i.test(body.error) || /_API_KEY/i.test(body.error))
    const err = new ApiError(message, res.status, {
      reason: isUnconfigured ? 'unconfigured' : undefined,
      body,
    })
    // Forward non-auth backend failures to Sentry (no-op when DSN unset).
    // 401 already gets its own session-expiry handler above.
    // Skip "unconfigured" 503s — they're expected operator misconfiguration,
    // not engineering bugs that need a Sentry issue.
    if (res.status !== 401 && !isUnconfigured) {
      captureError(err, { path, status: res.status, method: opts.method ?? 'GET' })
    }
    throw err
  }

  return res.json()
}

// ── Auth ──────────────────────────────────
export interface AuthUser {
  id: string
  orgId: string
  email: string
  name: string
  avatarUrl?: string
  preferredFrameworkId?: string
  roles: string[]
  roleNames: string[]
  permissions: string[]
  /** Session payload (api/_session.ts): most senior system role, landing route, Nexus staff flag. */
  primaryRole?: string | null
  homeRoute?: string
  isPlatformOperator?: boolean
  locale?: string | null
  /** Where the user may act: whole tenant, or these entities and their descendants. */
  scope?: SessionScope
}

export interface SessionScope {
  orgWide: boolean
  entities: Array<{ id: string; name: string; type: string }>
}

export interface LoginResponse {
  token: string
  user: AuthUser
}

export interface SsoDiscoverResponse {
  ssoAvailable: boolean
  connectionId?: string
  providerName?: string
}

export type LoginOrMfaResponse =
  | (LoginResponse & { mfaRequired?: false })
  | { mfaRequired: true; tempToken: string }

export interface MfaEnrollResponse {
  otpauthUri: string
  secret: string
  recoveryCodes: string[]
}

export interface MfaStatusResponse {
  enrolled: boolean
  enabled: boolean
  lastUsedAt: string | null
}

export const auth = {
  login: (email: string, password: string) =>
    request<LoginOrMfaResponse>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),

  ssoDiscover: (email: string) =>
    request<SsoDiscoverResponse>(`/auth/sso/discover?email=${encodeURIComponent(email)}`),

  ssoInitiate: (body: { email?: string; connectionId?: string; organisationId?: string }) =>
    request<{ authorizationUrl: string }>('/auth/sso/initiate', { method: 'POST', body: JSON.stringify(body) }),

  /** What an invitation link is for (public; api/auth/register.ts). */
  lookupInvite: (token: string) =>
    request<InvitationLookup>(`/auth/register?token=${encodeURIComponent(token)}`),

  /** Accept an invitation: creates the account and returns a session. */
  acceptInvite: (data: { token: string; name: string; password: string; consent: true; locale?: 'en' | 'zh' }) =>
    request<LoginResponse>('/auth/register', { method: 'POST', body: JSON.stringify(data) }),

  me: () => request<AuthUser>('/auth/me'),

  // ── Password reset ──
  forgotPassword: (email: string) =>
    request<{ ok: true }>('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),

  resetPassword: (token: string, password: string) =>
    request<{ ok: true }>('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) }),

  // ── TOTP MFA ──
  mfaStatus: () => request<MfaStatusResponse>('/auth/mfa/status'),

  mfaEnroll: () => request<MfaEnrollResponse>('/auth/mfa/enroll', { method: 'POST' }),

  mfaVerifyEnroll: (code: string) =>
    request<{ ok: true }>('/auth/mfa/verify-enroll', { method: 'POST', body: JSON.stringify({ code }) }),

  mfaVerify: (tempToken: string, code: string) =>
    request<LoginResponse & { usedRecoveryCode?: boolean }>('/auth/mfa/verify', {
      method: 'POST',
      body: JSON.stringify({ tempToken, code }),
    }),

  // ── Phone + SMS code (api/auth/otp.ts) ──
  otpSend: (countryCode: string, phone: string) =>
    request<{ sent: true; resendIn: number; expiresIn: number; demo: boolean; maskedPhone: string }>('/auth/otp', {
      method: 'POST', body: JSON.stringify({ action: 'send', countryCode, phone }),
    }),

  otpVerify: (countryCode: string, phone: string, code: string) =>
    request<LoginOrMfaResponse>('/auth/otp', {
      method: 'POST', body: JSON.stringify({ action: 'verify', countryCode, phone, code }),
    }),

  mfaDisable: (password: string) =>
    request<{ ok: true }>('/auth/mfa/disable', { method: 'POST', body: JSON.stringify({ password }) }),
}

// ── Persona home (api/dashboard/home.ts) ──
export const home = {
  get: () => request<import('../../shared/home').HomeResponse>('/dashboard/home'),
  /** 催办: one manual reminder per item per 24 h (E2's chase-assignment; 429 chase_too_soon otherwise). */
  chase: (id: string) =>
    request<{ ok: true }>('/org', { method: 'POST', body: JSON.stringify({ action: 'chase-assignment', id }) }),
}

// ── Users ─────────────────────────────────
export interface ApiUser {
  id: string
  email: string
  name: string
  avatar_url: string | null
  is_active: boolean
  created_at: string
  last_login: string | null
  roles: { id: string; name: string; slug: string }[]
}

export const users = {
  list: () => request<ApiUser[]>('/users'),

  update: (id: string, data: { name?: string; isActive?: boolean; roleIds?: string[] }) =>
    request<ApiUser>(`/users?id=${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(data) }),

  deactivate: (id: string) =>
    request<{ ok: boolean }>(`/users?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // ── Per-user notification preferences (self-edit) ────────────
  preferences: {
    get: () => request<UserPreferences>('/users?action=preferences'),
    update: (patch: Partial<Omit<UserPreferences, 'updated_at'>>) =>
      request<UserPreferences>('/users?action=preferences', {
        method: 'POST',
        body: JSON.stringify(patch),
      }),
  },
}

export interface UserPreferences {
  email_on_assignment: boolean
  email_on_review_request: boolean
  email_on_anomaly: boolean
  digest_frequency: 'none' | 'daily' | 'weekly'
  updated_at: string | null
}

// ── Roles ─────────────────────────────────
export interface ApiRole {
  id: string
  name: string
  slug: string
  description: string
  is_system: boolean
  created_at: string
  permissions: ApiPermission[]
  userCount: number
}

export interface ApiPermission {
  id: string
  resource: string
  action: string
  description: string
}

export const roles = {
  list: () => request<ApiRole[]>('/roles'),

  create: (data: { name: string; slug: string; description?: string; permissionIds?: string[] }) =>
    request<{ id: string }>('/roles', { method: 'POST', body: JSON.stringify(data) }),

  update: (id: string, data: { name?: string; description?: string; permissionIds?: string[] }) =>
    request<{ ok: boolean }>(`/roles/${id}`, { method: 'PUT', body: JSON.stringify(data) }),

  delete: (id: string) =>
    request<{ ok: boolean }>(`/roles/${id}`, { method: 'DELETE' }),
}

// ── Permissions ───────────────────────────
export const permissions = {
  list: () => request<ApiPermission[]>('/permissions'),
}

// ── Setup ─────────────────────────────────
// ── Facilities ───────────────────────────
export interface ApiFacility {
  id: string
  name: string
  code: string | null
  location: string | null
  country: string
  type: string | null
  latitude: number | null
  longitude: number | null
  production_volume: number
  is_active: boolean
  created_at: string
}

export const facilities = {
  list: () => request<ApiFacility[]>('/facilities'),
  get: (id: string) => request<ApiFacility>(`/facilities/${id}`),
  create: (data: Partial<ApiFacility>) =>
    request<ApiFacility>('/facilities', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: Partial<ApiFacility>) =>
    request<ApiFacility>(`/facilities/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deactivate: (id: string) =>
    request<{ ok: boolean }>(`/facilities/${id}`, { method: 'DELETE' }),
}

// ── Activity Data ────────────────────────
export interface ApiActivityData {
  id: string
  facility_id: string
  facility_name?: string
  source_id: string | null
  period_year: number
  period_month: number
  scope: number
  category: string | null
  subcategory: string | null
  fuel_type: string | null
  activity_value: number
  activity_unit: string | null
  emission_factor: number | null
  ef_source: string | null
  co2e_tonnes: number
  co2: number
  ch4: number
  n2o: number
  status: 'draft' | 'submitted' | 'approved' | 'rejected' | 'anchored'
  submitted_by: string | null
  approved_by: string | null
  submitted_at: string | null
  approved_at: string | null
  notes: string | null
  created_at: string
}

export const activityData = {
  list: (params?: { facility_id?: string; scope?: number; period_year?: number; period_month?: number; status?: string }) => {
    const qs = params ? '?' + new URLSearchParams(Object.entries(params).filter(([,v]) => v != null).map(([k,v]) => [k, String(v)])).toString() : ''
    return request<ApiActivityData[]>(`/activity-data${qs}`)
  },
  get: (id: string) => request<ApiActivityData>(`/activity-data/${id}`),
  create: (data: Partial<ApiActivityData>) =>
    request<ApiActivityData>('/activity-data', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: Partial<ApiActivityData>) =>
    request<ApiActivityData>(`/activity-data/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) =>
    request<{ ok: boolean }>(`/activity-data/${id}`, { method: 'DELETE' }),
}

// ── Dashboard ────────────────────────────
export interface DashboardKpi {
  totalEmissions: number
  scope1: number
  scope2: number
  scope3: number
  facilityCount: number
  yoyChange: number
  intensity: number
  dataPointsVerified: number
}

export interface DashboardData {
  kpi: DashboardKpi
  scopeBreakdown: { name: string; value: number }[]
  monthlyTrend: { month: string; scope1: number; scope2: number; scope3: number }[]
  recentActivity: { id: string; action: string; resource_type: string; user_name: string; created_at: string }[]
  facilityPerformance: { name: string; scope1: number; scope2: number; scope3: number; total: number; intensity: number; yoyChange: number }[]
}

export const dashboard = {
  get: () => request<DashboardData>('/dashboard'),
}

// ── Workflow ─────────────────────────────
export interface ApiWorkflowTask {
  id: string
  type: string
  title: string
  description: string | null
  status: 'pending' | 'in_review' | 'approved' | 'rejected' | 'anchored'
  facility_id: string | null
  facility_name: string | null
  data_type: string | null
  period: string | null
  priority: 'low' | 'medium' | 'high' | 'critical'
  assigned_to: string | null
  assigned_to_name: string | null
  assigned_by: string | null
  submitted_by: string | null
  submitted_by_name: string | null
  due_date: string | null
  completed_at: string | null
  comments: { userId: string; userName: string; text: string; timestamp: string }[]
  created_at: string
}

export const workflow = {
  list: (params?: { status?: string; assigned_to?: string; type?: string; priority?: string }) => {
    const qs = params ? '?' + new URLSearchParams(Object.entries(params).filter(([,v]) => v != null).map(([k,v]) => [k, String(v)])).toString() : ''
    return request<ApiWorkflowTask[]>(`/workflow${qs}`)
  },
  get: (id: string) => request<ApiWorkflowTask>(`/workflow/${id}`),
  create: (data: Partial<ApiWorkflowTask>) =>
    request<ApiWorkflowTask>('/workflow', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: { status?: string; comment?: string; assigned_to?: string }) =>
    request<ApiWorkflowTask>(`/workflow/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
}

// ── Blockchain ───────────────────────────
export interface ApiBlockchainRecord {
  id: string
  record_type: string
  reference_id: string | null
  data_hash: string
  previous_hash: string | null
  block_number: number
  transaction_hash: string
  verifier_did: string | null
  facility_name: string | null
  event_type: string | null
  status: 'submitted' | 'confirmed' | 'anchored'
  metadata: Record<string, unknown>
  created_at: string
}

export interface ChainVerifyReport {
  verified: boolean
  totalRecords: number
  brokenAt: number | null
  brokenReason?: string
  tipHash: string | null
}

export interface ChainAnchor {
  id: string
  tip_hash: string
  tip_block_number: number
  anchor_method: string
  calendar_url: string | null
  receipt_size: number | null
  status: 'pending' | 'confirmed' | 'failed'
  error_message: string | null
  anchored_at: string
  confirmed_at: string | null
  bitcoin_block_height: number | null
}

export const blockchain = {
  list: (params?: { record_type?: string; status?: string; facility_name?: string }) => {
    const qs = params ? '?' + new URLSearchParams(Object.entries(params).filter(([,v]) => v != null).map(([k,v]) => [k, String(v)])).toString() : ''
    return request<ApiBlockchainRecord[]>(`/blockchain${qs}`)
  },
  create: (data: { record_type: string; reference_id?: string; facility_name: string; event_type: string; metadata?: Record<string, unknown> }) =>
    request<ApiBlockchainRecord>('/blockchain', { method: 'POST', body: JSON.stringify(data) }),
  verify: () => request<ChainVerifyReport>('/blockchain?view=verify'),
  listAnchors: () => request<ChainAnchor[]>('/blockchain?view=anchors'),
  anchorTip: () => request<{ ok: boolean; anchor_id: string; tip_hash: string; tip_block: number; receipt_size: number; anchored_at: string; status: string; note?: string; alreadyAnchored?: boolean }>('/blockchain', { method: 'POST', body: JSON.stringify({ action: 'anchor-tip' }) }),
  anchorReceiptUrl: (anchorId: string) => `/api/blockchain?view=anchor-receipt&anchor_id=${encodeURIComponent(anchorId)}`,
}

// ── iXBRL preview / validation (report lifecycle client: src/features/reports/api.ts) ──
export interface IxbrlPreviewResult {
  xhtml: string
  concepts: number
  contexts: number
  units: number
  warnings: string[]
  coverage: Array<{
    conceptId: string
    label: string
    framework: string
    mapped: boolean
    valueId?: string
    griCode?: string
  }>
}

export interface IxbrlValidationResult {
  valid: boolean
  errors: Array<{ line?: number; message: string }>
  warnings: Array<{ line?: number; message: string }>
  stats: { facts: number; contexts: number; units: number; unknownConcepts: number }
}

export const ixbrl = {
  /** Generate a deep iXBRL preview (concept coverage + XHTML body). */
  preview: (params: { year: number; frameworks: string[]; includeUnapproved?: boolean }) => {
    const qs = new URLSearchParams({
      year: String(params.year),
      frameworks: params.frameworks.join(','),
    })
    if (params.includeUnapproved) qs.set('include-unapproved', '1')
    return request<IxbrlPreviewResult>(`/ixbrl/preview?${qs.toString()}`)
  },
  /** Validate an iXBRL XHTML document. */
  validate: (xhtml: string) =>
    request<IxbrlValidationResult>('/ixbrl/validate', {
      method: 'POST',
      body: JSON.stringify({ xhtml }),
    }),
}

// ── Analytics ────────────────────────────
export interface ApiAnomaly {
  id: string
  facility_id: string | null
  facility_name: string | null
  type: string
  severity: 'info' | 'warning' | 'critical'
  title: string
  description: string | null
  scope: number | null
  metric: string | null
  expected_value: number | null
  actual_value: number | null
  deviation_pct: number | null
  status: 'open' | 'investigating' | 'resolved' | 'dismissed'
  detected_at: string
  resolved_at: string | null
  created_at: string
}

// ── Disclosures ──────────────────────────
export interface ApiDisclosureResponse {
  id: string
  framework_code: string
  disclosure_code: string
  period_year: number
  response_data: Record<string, unknown>
  status: 'not_started' | 'in_progress' | 'complete' | 'approved'
  updated_by: string | null
  updated_at: string | null
  created_at: string
}

export const disclosures = {
  list: (params?: { framework_code?: string; period_year?: number; status?: string }) => {
    const qs = params ? '?' + new URLSearchParams(Object.entries(params).filter(([,v]) => v != null).map(([k,v]) => [k, String(v)])).toString() : ''
    return request<ApiDisclosureResponse[]>(`/disclosures${qs}`)
  },
  upsert: (data: { framework_code: string; disclosure_code: string; period_year: number; response_data: Record<string, unknown>; status: string }) =>
    request<ApiDisclosureResponse>('/disclosures', { method: 'POST', body: JSON.stringify(data) }),
}

// ── Nexus (SRD v2.0 action/view dispatchers) ─────────────

export interface NexusQuestionnaireItem {
  id: string
  section: string
  subsection: string
  gri_code: string
  line_item: string
  /** Simplified Chinese wording, when the framework provides it. Display via itemLabel(). */
  line_item_zh?: string | null
  unit: string | null
  scope_split: string | null
  default_workflow_role: 'AUTO' | 'FM' | 'SO' | 'TL'
  entry_mode_default: 'Manual' | 'Calculator' | 'Connector'
  target_fy2026: number | null
  footnote_refs: string[]
  reporting_scope: 'group' | 'jv'
}

export interface NexusHistoricalPoint {
  year: number
  scope_key: string | null
  value: number
  source_report: string
  confidence_score: number
}

export interface NexusDataValue {
  id: string
  questionnaire_item_id: string
  reporting_year_id: string
  facility_id: string | null
  scope_key: string | null
  value: number | null
  unit: string | null
  entry_mode: 'Manual' | 'Calculator' | 'Connector' | null
  status: 'not_started' | 'draft' | 'submitted' | 'reviewed' | 'approved' | 'rejected' | 'published'
  value_hash: string | null
  comment: string | null
  entered_by: string | null
  entered_at: string | null
  submitted_at: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  approved_by: string | null
  approved_at: string | null
  // joined from questionnaire_item when returned by queue views
  line_item?: string
  /** Simplified Chinese wording, when the framework provides it. Display via itemLabel(). */
  line_item_zh?: string | null
  gri_code?: string
  section?: string
}

export interface NexusEvidence {
  id: string
  filename: string
  file_type: string | null
  file_size: number
  file_hash: string
  uploaded_at: string
  uploaded_by_name: string | null
}

export interface NexusAuditEvent {
  id: string
  data_value_id: string
  event_type: 'entered' | 'submitted' | 'reviewed' | 'approved' | 'rejected' | 'published' | 'assigned' | 'overridden'
  actor_user_id: string | null
  actor_name: string | null
  actor_email: string | null
  actor_platform_role: string | null
  actor_workflow_role: string | null
  timestamp: string
  previous_hash: string
  new_hash: string
  comment: string | null
}

/**
 * Dedupe questionnaire-item rows by their canonical disclosure key. The DB
 * holds duplicate rows (the seed has been re-run several times without
 * cleanup) — same gri_code + line_item + scope_split + reporting_scope +
 * unit, different UUIDs. We pick the first row per key and drop the rest so
 * every catalogue view (Calculators, Data entry picker, Workflow, Content
 * index, etc.) shows each disclosure exactly once.
 *
 * Existing assignments that reference one of the dropped IDs still work —
 * the assignment row carries its own questionnaire_item_id, and the entry
 * page looks up by ID, not by listing the tree.
 */
function dedupeQuestionnaireItems(items: NexusQuestionnaireItem[]): NexusQuestionnaireItem[] {
  const seen = new Set<string>()
  const out: NexusQuestionnaireItem[] = []
  for (const it of items) {
    const key = [
      it.gri_code, it.line_item, it.scope_split ?? '', it.reporting_scope ?? '', it.unit ?? '',
    ].join('|')
    if (seen.has(key)) continue
    seen.add(key)
    out.push(it)
  }
  return out
}

export const nexus = {
  // Questionnaire tree — scoped to a framework. Defaults to GRI 305 (Phase 1).
  tree: async (frameworkId: string = 'gri') => {
    const raw = await request<NexusQuestionnaireItem[]>(
      `/workflow?view=tree&framework_id=${encodeURIComponent(frameworkId)}`,
    )
    return dedupeQuestionnaireItems(raw)
  },

  // Historical 4-year reference for a specific question
  historical: (questionId: string) =>
    request<NexusHistoricalPoint[]>(`/workflow?view=historical&question_id=${encodeURIComponent(questionId)}`),

  /** Evidence files on an assignment (the one record a figure travels through). */
  listEvidence: (assignment_id: string) =>
    request<NexusEvidence[]>(`/workflow?view=evidence&assignment_id=${encodeURIComponent(assignment_id)}`),

  /** Upload a file onto an assignment; the server records it in evidence_ids and bumps the version. */
  uploadEvidence: async (assignment_id: string, file: File, expected_version?: number): Promise<NexusEvidence & { row_version: number }> => {
    const content_base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => {
        const result = reader.result as string
        resolve(result.split(',', 2)[1] ?? '')
      }
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(file)
    })
    return request<NexusEvidence & { row_version: number }>('/workflow', {
      method: 'POST',
      body: JSON.stringify({
        action: 'upload-evidence',
        assignment_id,
        filename: file.name,
        file_type: file.type || null,
        content_base64,
        ...(expected_version != null ? { expected_version } : {}),
      }),
    })
  },

  removeEvidence: (evidence_id: string) =>
    request<{ ok: true; row_version: number }>('/workflow', {
      method: 'POST',
      body: JSON.stringify({ action: 'remove-evidence', evidence_id }),
    }),

  evidenceDownloadUrl: (evidence_id: string) =>
    `/api/workflow?view=evidence-file&evidence_id=${encodeURIComponent(evidence_id)}`,

  // Blockchain trail
  trail: (data_value_id: string) =>
    request<NexusAuditEvent[]>(`/blockchain?view=trail&data_value_id=${encodeURIComponent(data_value_id)}`),

  hash: (data_value_id: string) =>
    request<{ value_hash: string; status: string }>(`/blockchain?view=hash&data_value_id=${encodeURIComponent(data_value_id)}`),
}

// ── Approved values + assignment history (api/_approvedValues.ts) ──
/** An approved figure as reports cite it: immutable approval id + content hash. */
export interface ApprovedValue {
  approvalId: string
  assignmentId: string
  questionId: string
  frameworkId: string
  griCode: string
  lineItem: string
  lineItemZh: string | null
  entityId: string
  periodId: string
  responseType: string
  value: number | null
  valueText: string | null
  unit: string | null
  narrativeBody: string | null
  evidenceIds: string[]
  approvedBy: string | null
  approvedByName: string | null
  approvedAt: string
  contentHash: string
  current: boolean
  supersededAt: string | null
  supersededReason: string | null
}

export interface AssignmentHistory {
  events: Array<{ id: string; action: string; kind: string | null; from: string | null; to: string | null; comment: string | null; actor_name: string | null; actor_email: string | null; at: string }>
  reminders: Array<{ id: string; kind: string; recipient: string; note: string | null; sender_name: string | null; at: string }>
  approvals: ApprovedValue[]
}

export const collection = {
  approvedValues: (q: { periodId: string; entityId?: string; questionId?: string; frameworkId?: string; griCode?: string }) => {
    const p = new URLSearchParams({ view: 'approved-values', period_id: q.periodId })
    if (q.entityId) p.set('entity_id', q.entityId)
    if (q.questionId) p.set('question_id', q.questionId)
    if (q.frameworkId) p.set('framework_id', q.frameworkId)
    if (q.griCode) p.set('gri_code', q.griCode)
    return request<ApprovedValue[]>(`/workflow?${p.toString()}`)
  },
  approval: (id: string) => request<ApprovedValue>(`/workflow?view=approval&id=${encodeURIComponent(id)}`),
  history: (assignmentId: string) => request<AssignmentHistory>(`/workflow?view=assignment-history&id=${encodeURIComponent(assignmentId)}`),
}

// ── Concept mappings (linked-data propagation) ──────────────
export interface ConceptPeer {
  id: string
  concept_key: string
  framework_id: string
  questionnaire_item_id: string
  unit_conversion: number
  gri_code: string | null
  line_item: string | null
  /** Simplified Chinese wording, when the framework provides it. Display via itemLabel(). */
  line_item_zh?: string | null
  unit: string | null
  section: string | null
}

export interface ConceptMappingsResp {
  concept_key: string | null
  mappings: ConceptPeer[]
}

export const conceptMappings = {
  forQuestion: (questionnaire_item_id: string) =>
    request<ConceptMappingsResp>(`/concept-mappings?questionnaire_item_id=${encodeURIComponent(questionnaire_item_id)}`),
  forConcept: (concept_key: string) =>
    request<ConceptMappingsResp>(`/concept-mappings?concept_key=${encodeURIComponent(concept_key)}`),
  override: (data_value_id: string) =>
    request<{ ok: true; id: string; is_overridden: boolean; derived_from: string | null }>('/concept-mappings', {
      method: 'POST',
      body: JSON.stringify({ action: 'override', data_value_id }),
    }),
}

// ── AI Drafting ──────────────────────────
export interface AiDraftUsage {
  tokensIn?: number
  tokensOut?: number
  cached?: number
}

/**
 * Mandatory AI-content labelling fields present on every AI response
 * (CAC 《人工智能生成合成内容标识办法》). Render `ai_label` next to the text.
 */
export interface AiGeneratedLabel {
  ai_generated?: true
  ai_label?: string
  ai_provider?: 'anthropic' | 'openai_compatible' | null
  ai_model?: string | null
  locale?: 'en' | 'zh' | 'th'
}

/** Error codes returned by AI endpoints: 403 `ai_disabled`, 503 `ai_not_configured`. */
export function isAiDisabledError(err: unknown): err is ApiError {
  return err instanceof ApiError && err.status === 403 &&
    typeof err.body === 'object' && err.body !== null && (err.body as { code?: string }).code === 'ai_disabled'
}

/** Framework ids accepted by POST /api/ai/draft. */
export type AiDraftFramework = 'gri' | 'csrd' | 'tcfd' | 'cdp' | 'issb' | 'cn-sse' | 'cn-csds' | 'hkex-esg' | 'cass-esg'

export interface AiDraftResponse extends AiGeneratedLabel {
  text: string
  usage: AiDraftUsage
}

export interface AiExtractionResult {
  /** UUID of the persisted `ai_extractions` row. Null when persistence failed
   *  but the inference itself succeeded — clients should still display the
   *  result, just skip the accept call. */
  id: string | null
  value: number
  unit: string | null
  period: string | null
  supplier: string | null
  confidence: number
  reasoning: string
  additionalNotes: string | null
}

export interface AiExtractionResponse extends AiGeneratedLabel {
  extraction: AiExtractionResult
  usage: AiDraftUsage
}

export interface AiExtractRequest {
  evidenceId: string
  questionnaireItemId?: string
  expectedUnit?: string
  expectedPeriod?: string
  lineItemHint?: string
}

// ── AI Emission-Factor matcher ────────────
export interface AiEfRow {
  id: string
  scope: number
  category: string
  subcategory: string | null
  fuel_or_activity: string
  region: string
  unit: string
  co2e_per_unit: number | string
  co2_per_unit: number | string | null
  ch4_per_unit: number | string | null
  n2o_per_unit: number | string | null
  source: string
  source_version: string | null
  valid_from: string
  valid_to: string | null
  notes: string | null
}

export interface AiEfAlternate {
  ef: AiEfRow
  confidence: number
  reasoning: string
}

export interface AiEfMatchResponse extends AiGeneratedLabel {
  match: {
    id: string | null
    ef: AiEfRow
    confidence: number
    reasoning: string
    alternates: AiEfAlternate[]
    overallNotes: string | null
  }
  usage: AiDraftUsage
}

export interface AiEfMatchRequest {
  vendorName: string
  spendCategory?: string
  region?: 'UK' | 'US' | 'EU' | 'GLOBAL' | 'IN' | 'CN' | 'JP' | 'AU' | 'CA' | 'DE' | 'FR'
  spendAmount?: number
  spendCurrency?: string
  scope?: 1 | 2 | 3
  category?: string
}

export const ai = {
  draft: (data: { framework: AiDraftFramework | string; section: string; tone?: string }) =>
    request<AiDraftResponse>('/ai/draft', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  extractEvidence: (data: AiExtractRequest) =>
    request<AiExtractionResponse>('/ai/extract-evidence', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  acceptExtraction: (data: { extractionId: string; assignmentId: string }) =>
    request<{ ok: true }>('/ai/accept-extraction', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  matchEf: (data: AiEfMatchRequest) =>
    request<AiEfMatchResponse>('/ai/match-ef', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  acceptEfMatch: (matchId: string) =>
    request<{ ok: true; id: string; acceptedAt: string }>('/ai/accept-ef-match', {
      method: 'POST',
      body: JSON.stringify({ matchId }),
    }),
  narrateAnomaly: (anomalyId: string, regenerate?: boolean) =>
    request<AiNarrateAnomalyResponse>('/ai/narrate-anomaly', {
      method: 'POST',
      body: JSON.stringify({ anomalyId, regenerate: regenerate ?? false }),
    }),
  listAnomaliesForNarration: () =>
    request<{ anomalies: AiAnomalyListItem[] }>('/ai/narrate-anomaly'),
  analyzeGaps: (data: AiAnalyzeGapsRequest) =>
    request<AiAnalyzeGapsResponse>('/ai/analyze-gaps', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
}

// ── AI Gap Analysis (Workiva "ESRS Intelligence" feature) ────────
export interface AiAnalyzeGapsRequest {
  frameworkId: string
  reportingYear: number
  question: string
  scope?: 'gaps' | 'coverage' | 'quality' | 'custom'
  regenerate?: boolean
}

export interface AiGapMissingItem {
  code: string
  lineItem: string
  why_critical: string
  estimated_effort: 'low' | 'medium' | 'high'
  suggested_owner_role?: string
}

export interface AiGapQualityIssue {
  code: string
  issue: string
}

export interface AiGapAnalysis {
  summary: string
  missingCount: number
  missingItems: AiGapMissingItem[]
  qualityIssues: AiGapQualityIssue[]
  recommendedNextSteps: string[]
}

export interface AiAnalyzeGapsResponse extends AiGeneratedLabel {
  id?: string | null
  analysis: AiGapAnalysis
  cached: boolean
  generatedAt: string
  coverage?: { required: number; filled: number; inProgress: number; missing: number }
  usage: AiDraftUsage
}

// ── XBRL footnotes (Fact Details panel) ─────────────────────────
export interface XbrlFootnote {
  id: string
  data_value_id: string
  footnote_text: string
  created_by: string | null
  created_at: string
  author_name?: string | null
}

export const footnotes = {
  list: (dataValueId: string) =>
    request<{ footnotes: XbrlFootnote[] }>(`/footnotes?data_value_id=${encodeURIComponent(dataValueId)}`),
  create: (dataValueId: string, footnoteText: string) =>
    request<{ footnote: XbrlFootnote }>('/footnotes', {
      method: 'POST',
      body: JSON.stringify({ data_value_id: dataValueId, footnote_text: footnoteText }),
    }),
  remove: (id: string) =>
    request<{ ok: true; id: string }>(`/footnotes?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
}

export interface AiNarrateAnomalyResponse extends AiGeneratedLabel {
  narrative: string
  generatedAt: string | null
  cached: boolean
  usage: AiDraftUsage
}

export interface AiAnomalyListItem {
  id: string
  facility_id: string | null
  facility_name: string | null
  type: string
  severity: 'info' | 'warning' | 'critical'
  title: string
  description: string | null
  scope: number | null
  metric: string | null
  expected_value: number | null
  actual_value: number | null
  deviation_pct: number | null
  status: 'open' | 'investigating' | 'resolved' | 'dismissed'
  detected_at: string
  ai_narrative: string | null
  ai_narrative_generated_at: string | null
}

// ── SCIM tokens ──────────────────────────
export interface ScimToken {
  id: string
  prefix: string
  defaultRoleSlug: string
  isActive: boolean
  createdAt: string
  lastUsedAt: string | null
}

export interface ScimTokenCreated extends ScimToken {
  token: string
  warning: string
}

export const scim = {
  list: () => request<ScimToken[]>('/admin/scim-tokens'),
  create: (defaultRoleSlug?: string) =>
    request<ScimTokenCreated>('/admin/scim-tokens', {
      method: 'POST',
      body: JSON.stringify({ defaultRoleSlug }),
    }),
  revoke: (id: string) =>
    request<{ ok: boolean }>(`/admin/scim-tokens?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
}

// ── Programmatic API keys ────────────────
export interface ApiKey {
  id: string
  name: string
  prefix: string
  scopes: string[]
  expiresAt: string | null
  lastUsedAt: string | null
  isActive: boolean
  createdAt: string
}

export interface ApiKeyListResponse {
  standardScopes: string[]
  keys: ApiKey[]
}

export interface ApiKeyCreated {
  token: string
  warning: string
  key: ApiKey
}

export const apiKeys = {
  list: () => request<ApiKeyListResponse>('/admin/api-keys'),
  create: (data: { name: string; scopes: string[]; expiresInDays?: number }) =>
    request<ApiKeyCreated>('/admin/api-keys', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  revoke: (id: string) =>
    request<{ ok: boolean }>(`/admin/api-keys?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
}

// ── Health / system status ───────────────
export interface HealthResponse {
  ok: boolean
  timestamp: string
  version: string
  region: string
  db: { ok: boolean; latencyMs?: number; error?: string }
  integrations: {
    email:      { configured: boolean; provider: 'resend' | null }
    sso:        { configured: boolean; provider: 'workos' | null }
    ai:         { configured: boolean; provider: 'claude' | null }
    realtime:   { configured: boolean; provider: 'liveblocks' | null }
    sentry:     { configured: boolean }
    euRegion:   { configured: boolean }
    apacRegion: { configured: boolean }
    cnRegion?:  { configured: boolean }
    sms?:       { configured: boolean }
  }
}

export const system = {
  /** Public — no auth header. Used by the admin system-status page. */
  health: async (): Promise<HealthResponse> => {
    const res = await fetch('/api/health')
    if (!res.ok && res.status !== 503) throw new Error(`health probe failed: ${res.status}`)
    return res.json()
  },
}

// ── ERP Connectors ───────────────────────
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
  | 'sap_s4hana' | 'oracle_fusion' | 'netsuite' | 'workday' | 'salesforce'
  | 'snowflake'  | 'aws' | 'gcp' | 'azure' | 'generic_rest'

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
  apiKeyFields: Array<{ label: string; key: string; secret: boolean; description?: string; placeholder?: string }> | null
  /** True when the server has the OAuth client_id/secret env vars set. */
  serverConfigured: boolean
  /** 'coming_soon' entries are catalogue-only and can never be connected. */
  status?: 'live' | 'coming_soon'
  market?: string | null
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

export interface ConnectorSyncResult {
  runId: string
  rowsFetched: number
  rowsImported: number
  rowsFailed: number
  errors: Array<{ row: number | string; error: string }>
}

export const connectors = {
  templates: (params?: { source?: string; scope?: number }) => {
    const qs = params ? '?' + new URLSearchParams(Object.entries(params).filter(([,v]) => v != null).map(([k,v]) => [k, String(v)])).toString() : ''
    return request<ConnectorTemplate[]>(`/connectors/templates${qs}`)
  },
  import: (data: { templateId: string; fileName: string; rows: Record<string, string>[]; mappingOverride?: Record<string, string> }) =>
    request<ConnectorImportResult>('/connectors/import', { method: 'POST', body: JSON.stringify(data) }),
  imports: () => request<ConnectorImportSummary[]>('/connectors/imports'),
  // Live connector framework — OAuth + API-key adapters.
  list: () => request<ConnectorListResponse>('/connectors/connections'),
  get: (id: string) => request<{ connection: ConnectorConnectionRow; runs: ConnectorSyncRun[] }>(`/connectors/connections/${id}`),
  disconnect: (id: string) =>
    request<{ ok: true }>(`/connectors/connections/${id}`, { method: 'DELETE' }),
  startOAuth: (provider: ConnectorProvider, baseUrl?: string) =>
    request<{ authorizationUrl: string; state: string; baseUrl: string | null }>(
      '/connectors/oauth/start',
      { method: 'POST', body: JSON.stringify({ provider, baseUrl }) },
    ),
  sync: (connectionId: string, opts: { fromDate?: string; toDate?: string; providerOptions?: Record<string, unknown> } = {}) =>
    request<ConnectorSyncResult>('/connectors/sync', {
      method: 'POST',
      body: JSON.stringify({ connectionId, ...opts }),
    }),
}

// ── Audit Log ────────────────────────────
export interface ApiAuditEntry {
  id: string
  user_id: string | null
  user_name: string | null
  action: string
  resource_type: string
  resource_id: string | null
  details: Record<string, unknown>
  ip_address: string | null
  created_at: string
}

export interface AuditExplorerParams {
  from?: string
  to?: string
  actorId?: string
  actions?: string[]
  resourceTypes?: string[]
  limit?: number
  offset?: number
}
export interface AuditExplorerEntry {
  id: string
  user_id: string | null
  user_name: string | null
  user_email: string | null
  action: string
  resource_type: string
  resource_id: string | null
  details: Record<string, unknown> | null
  ip_address: string | null
  created_at: string
}
export interface AuditExplorerResponse {
  rows: AuditExplorerEntry[]
  total: number
  limit: number
  offset: number
}

function auditQs(params?: AuditExplorerParams): string {
  if (!params) return ''
  const p = new URLSearchParams()
  if (params.from) p.set('from', params.from)
  if (params.to) p.set('to', params.to)
  if (params.actorId) p.set('actorId', params.actorId)
  if (params.actions && params.actions.length) p.set('actions', params.actions.join(','))
  if (params.resourceTypes && params.resourceTypes.length) p.set('resourceTypes', params.resourceTypes.join(','))
  if (params.limit != null) p.set('limit', String(params.limit))
  if (params.offset != null) p.set('offset', String(params.offset))
  const s = p.toString()
  return s ? '?' + s : ''
}

export const auditLog = {
  // Legacy shape — narrow list filter, used by dashboard/anomaly screens.
  list: (params?: { resource_type?: string; user_id?: string }) => {
    const qs = params ? '?' + new URLSearchParams(Object.entries(params).filter(([,v]) => v != null).map(([k,v]) => [k, String(v)])).toString() : ''
    return request<ApiAuditEntry[]>(`/audit${qs}`)
  },
  // Full explorer — paginated, multi-filter. Used by /admin/audit.
  explore: (params?: AuditExplorerParams) =>
    request<AuditExplorerResponse>(`/audit${auditQs(params)}`),
}

/**
 * CSV download for the audit explorer. Re-uses the bearer-auth `request`
 * pipeline via fetch directly (since `request` JSON-decodes the response).
 */
export async function downloadAuditCsv(params?: AuditExplorerParams): Promise<Blob> {
  const token = localStorage.getItem('aeiforo_token')
  const qs = auditQs(params)
  const sep = qs ? '&' : '?'
  const url = `/api/audit${qs}${sep}format=csv`
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!res.ok) throw new Error(`Audit CSV export failed (${res.status})`)
  return res.blob()
}

// ── PCAF Financed Emissions ──────────────
export type PcafAssetClass =
  | 'listed_equity'
  | 'corporate_bond'
  | 'business_loan'
  | 'unlisted_equity'
  | 'project_finance'
  | 'commercial_real_estate'
  | 'mortgage'
  | 'motor_vehicle_loan'
  | 'sovereign_debt'

export interface PcafCalculateResponse {
  attributionFactor: number
  financedScope1?: number
  financedScope2?: number
  financedScope3?: number
  financedTotal: number
  dataQualityScore: 1 | 2 | 3 | 4 | 5
  rationale: string
  warnings: string[]
  methodologyUrl: string
}

export interface PcafAsset {
  id: string
  org_id: string
  reporting_year: number
  asset_class: PcafAssetClass
  counterparty_name: string
  counterparty_sector: string | null
  counterparty_country: string | null
  outstanding_amount: number | string
  reporting_currency: string
  total_value: number | string | null
  total_value_basis: string | null
  attribution_factor: number | string
  reported_emissions_scope1: number | string | null
  reported_emissions_scope2: number | string | null
  reported_emissions_scope3: number | string | null
  estimated_emissions: number | string | null
  emissions_basis: 'reported' | 'physical_activity_estimate' | 'economic_estimate' | null
  financed_emissions_scope1: number | string | null
  financed_emissions_scope2: number | string | null
  financed_emissions_scope3: number | string | null
  financed_emissions_total: number | string
  data_quality_score: number
  data_quality_rationale: string | null
  notes: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface PcafPortfolioSummary {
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
  by_asset_class: Array<{
    asset_class: PcafAssetClass
    asset_count: number
    outstanding_total: number
    financed_total: number
    financed_scope1: number
    financed_scope2: number
    financed_scope3: number
    weighted_dq: number
  }>
  top_emitters: Array<{
    id: string
    counterparty_name: string
    asset_class: PcafAssetClass
    outstanding_amount: number
    financed_emissions_total: number
    data_quality_score: number
  }>
}

export interface PcafCreateAssetBody {
  reportingYear: number
  assetClass: PcafAssetClass
  counterpartyName: string
  counterpartySector?: string
  counterpartyCountry?: string
  outstandingAmount: number
  reportingCurrency?: string
  totalValue?: number
  totalValueBasis?: string
  attributionFactor: number
  reportedEmissionsScope1?: number
  reportedEmissionsScope2?: number
  reportedEmissionsScope3?: number
  estimatedEmissions?: number
  emissionsBasis?: 'reported' | 'physical_activity_estimate' | 'economic_estimate'
  financedEmissionsScope1?: number
  financedEmissionsScope2?: number
  financedEmissionsScope3?: number
  financedEmissionsTotal: number
  dataQualityScore: 1 | 2 | 3 | 4 | 5
  dataQualityRationale?: string
  notes?: string
}

export const pcaf = {
  calculate: (body: { assetClass: PcafAssetClass; inputs: Record<string, unknown>; reportingYear: number }) =>
    request<PcafCalculateResponse>('/pcaf/calculate', { method: 'POST', body: JSON.stringify(body) }),
  listAssets: (year: number, assetClass?: PcafAssetClass) => {
    const qs = new URLSearchParams({ year: String(year) })
    if (assetClass) qs.set('asset_class', assetClass)
    return request<PcafAsset[]>(`/pcaf/assets?${qs.toString()}`)
  },
  createAsset: (body: PcafCreateAssetBody) =>
    request<PcafAsset>('/pcaf/assets', { method: 'POST', body: JSON.stringify(body) }),
  deleteAsset: (id: string) =>
    request<{ ok: boolean; id: string }>(`/pcaf/assets?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  summary: (year: number) =>
    request<PcafPortfolioSummary>(`/pcaf/portfolio-summary?year=${year}`),
  syncToScope3: (body: { reportingYear: number; facilityId: string; periodMonth?: number }) =>
    request<{
      ok: true
      activity_data_id: string
      asset_count: number
      total_financed_emissions: number
      weighted_data_quality: number
    }>('/pcaf/sync-scope3', { method: 'POST', body: JSON.stringify(body) }),
}

// ══════════════════════════════════════════════════════════════════════════
// China platform features (Phase 4) — org market settings, IM webhooks,
// user language, regulatory calendar, green power & carbon-credit ledger.
// ══════════════════════════════════════════════════════════════════════════

export type AppLocale = 'en' | 'zh' | 'th'
export type OrgMarket = 'global' | 'cn'
export type AiProviderId = 'anthropic' | 'openai_compatible'
export type CrossBorderStatus =
  | 'not_assessed' | 'no_transfer' | 'exempt' | 'standard_contract' | 'certification' | 'security_assessment'
export type ListingVenue = 'SSE' | 'SZSE' | 'BSE' | 'HKEX' | 'OTHER'

export interface OrgSettings {
  org_id: string
  market: OrgMarket
  data_residency_region: 'us' | 'eu' | 'apac' | 'cn' | null
  /** ICP 备案号, e.g. 京ICP备12345678号-1 */
  icp_number: string | null
  /** 等保 (MLPS 2.0) level 1–5 */
  mlps_level: number | null
  cross_border_status: CrossBorderStatus | null
  ai_enabled: boolean
  /** null = automatic (cn → openai_compatible, else anthropic) */
  ai_provider: AiProviderId | null
  timezone: string | null
  currency: string | null
  /** 'MM-DD', null = 12-31 */
  fiscal_year_end: string | null
  listing_venues: ListingVenue[] | null
  updated_at: string | null
  updated_by: string | null
}

/** Data residency is fixed at provisioning: the server refuses a change (409 `residency_fixed`). */
export type OrgSettingsPatch = Partial<Omit<OrgSettings, 'org_id' | 'updated_at' | 'updated_by' | 'data_residency_region'>>

export interface OrgAiAvailability {
  enabled: boolean
  disabled_reason: 'deployment' | 'organisation' | null
  provider: AiProviderId
  provider_label: string
  model: string | null
  configured: boolean
  supports: { pdf: boolean; images: boolean }
}

export interface OrgSettingsResponse {
  settings: OrgSettings
  /** false when the org has never saved settings (defaults shown). */
  stored: boolean
  effective: {
    default_locale: AppLocale
    timezone: string
    currency: string | null
    fiscal_year_end: string
    ai_provider: AiProviderId
  }
  ai: OrgAiAvailability
  changes?: Record<string, { from: unknown; to: unknown }>
}

export const orgSettings = {
  /** Any signed-in member. */
  get: () => request<OrgSettingsResponse>('/org-settings'),
  /** Requires admin.org. Unknown keys → 400. */
  update: (patch: OrgSettingsPatch) =>
    request<OrgSettingsResponse>('/org-settings', { method: 'PUT', body: JSON.stringify(patch) }),
}

export type ImChannelId = 'dingtalk' | 'feishu' | 'wecom'

export interface OrgWebhook {
  id: string
  channel: ImChannelId
  label: string | null
  /** Masked URL, e.g. "oapi.dingtalk.com/…a1b2" — the real URL is write-only. */
  webhook_hint: string | null
  has_secret: boolean
  enabled: boolean
  /** Notification kinds forwarded; null = all kinds. */
  kinds: string[] | null
  last_test_at: string | null
  last_test_ok: boolean | null
  last_test_error: string | null
  created_at: string
  updated_at: string
}

export interface OrgWebhookInput {
  channel: ImChannelId
  webhook_url: string
  /** DingTalk 加签 / Feishu 签名校验 secret. Not supported for WeCom. */
  secret?: string | null
  label?: string | null
  enabled?: boolean
  kinds?: string[] | null
}

export const orgWebhooks = {
  /** Requires admin.org. `env_fallback_active` = org has no rows and the env-var bots apply. */
  list: () => request<{ channels: OrgWebhook[]; env_fallback_active: boolean }>('/org-webhooks'),
  /** Upsert by channel (one webhook per channel per org). */
  save: (input: OrgWebhookInput) =>
    request<{ channel: OrgWebhook }>('/org-webhooks', { method: 'POST', body: JSON.stringify(input) }),
  update: (id: string, patch: Partial<Omit<OrgWebhookInput, 'channel'>>) =>
    request<{ channel: OrgWebhook }>(`/org-webhooks?id=${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(patch) }),
  remove: (id: string) =>
    request<{ ok: true }>(`/org-webhooks?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  test: (id: string) =>
    request<{ ok: boolean; error?: string }>(`/org-webhooks?action=test&id=${encodeURIComponent(id)}`, { method: 'POST' }),
}

export interface UserLocaleResponse {
  /** Stored preference (null = follow browser / org market). */
  locale: AppLocale | null
  /** What the server uses for this user right now. */
  resolved: AppLocale
  supported: AppLocale[]
}

export const userLocale = {
  get: () => request<UserLocaleResponse>('/user-locale'),
  /** Call when the user switches language so emails/notifications follow. */
  set: (locale: AppLocale | null) =>
    request<UserLocaleResponse>('/user-locale', { method: 'PUT', body: JSON.stringify({ locale }) }),
}

/** Map an i18next language ('zh-CN', 'en-GB') to the server locale. */
export function toAppLocale(lng: string | null | undefined): AppLocale {
  if (!lng) return 'en'
  if (lng.startsWith('zh')) return 'zh'
  return 'en'
}

export type CalendarRegion = 'CN' | 'HK' | 'EU' | 'GLOBAL'

export interface RegulatoryCalendarItem {
  id: string
  region: CalendarRegion
  /** src/lib/frameworks.ts id (link target), or null for obligations without a module. */
  framework_id: string | null
  kind: 'mandatory' | 'voluntary'
  fiscal_year: number
  title: string
  detail: string
  /** YYYY-MM-DD, or null when set by annual notice (see due_note). */
  due_date: string | null
  due_note: string | null
  days_until: number | null
  status: 'upcoming' | 'due_soon' | 'overdue' | 'no_fixed_date'
  /** Matches an enabled framework or the org's listing venue. */
  highlighted: boolean
  source_url: string | null
}

export interface RegulatoryCalendarResponse {
  items: RegulatoryCalendarItem[]
  today: string
  timezone: string
  market: OrgMarket
  fiscal_year_end: string
  enabled_frameworks: string[]
  locale: AppLocale
}

export const regulatoryCalendar = {
  get: (params: { regions?: CalendarRegion[]; fy?: number } = {}) => {
    const q = new URLSearchParams()
    if (params.regions?.length) q.set('region', params.regions.join(','))
    if (params.fy) q.set('fy', String(params.fy))
    const qs = q.toString()
    return request<RegulatoryCalendarResponse>(`/regulatory-calendar${qs ? `?${qs}` : ''}`)
  },
}

export type GreenInstrumentType = 'gec' | 'green_power_trade' | 'irec' | 'ppa' | 'other'
export type CarbonCreditStandard = 'CCER' | 'CEA' | 'VCS' | 'GS' | 'CDM' | 'other'

export interface GreenCertificate {
  id: string
  /** gec = 绿证, green_power_trade = 绿电交易 */
  instrument_type: GreenInstrumentType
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
  created_at: string
  updated_at: string
}

export type GreenCertificateInput = Omit<GreenCertificate, 'id' | 'created_at' | 'updated_at' | 'certificate_id' | 'facility_id' | 'entity_id' | 'supplier' | 'energy_source' | 'province' | 'evidence_id' | 'notes'> &
  Partial<Pick<GreenCertificate, 'certificate_id' | 'facility_id' | 'entity_id' | 'supplier' | 'energy_source' | 'province' | 'evidence_id' | 'notes'>>

export interface CarbonCredit {
  id: string
  standard: CarbonCreditStandard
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
  created_at: string
  updated_at: string
}

export type CarbonCreditInput = Pick<CarbonCredit, 'standard' | 'tco2e'> &
  Partial<Omit<CarbonCredit, 'id' | 'created_at' | 'updated_at' | 'standard' | 'tco2e'>>

export interface GreenLedgerTotals {
  year: number
  certificates: { total_mwh: number; by_type: Partial<Record<GreenInstrumentType, number>> }
  credits: {
    retired_tco2e: number
    ccer_retired_tco2e: number
    by_standard: Partial<Record<CarbonCreditStandard, number>>
    by_vintage: Record<string, number>
  }
  market_based_scope2: {
    purchased_mwh: number | null
    certified_mwh: number
    applied_certified_mwh: number
    residual_mwh: number | null
    residual_factor_kg_per_kwh: number | null
    market_based_tco2e: number | null
    note: string
  }
  cn_sse_climate: {
    carbon_credits_retired_tco2e: number
    ccer_retired_tco2e: number
    green_certificate_mwh: number
    green_power_trade_mwh: number
    renewable_share_pct: number | null
  }
}

export const greenLedger = {
  /** Requires data.view. */
  list: (year: number, kind?: 'eac' | 'credit') =>
    request<{ year: number; certificates: GreenCertificate[]; credits: CarbonCredit[]; totals: GreenLedgerTotals }>(
      `/green-certificates?year=${year}${kind ? `&kind=${kind}` : ''}`,
    ),
  /** Requires data.view. Overrides default to activity_data electricity and the CN residual factor (cn orgs). */
  totals: (year: number, opts: { purchasedMwh?: number; residualFactor?: number } = {}) => {
    const q = new URLSearchParams({ view: 'totals', year: String(year) })
    if (opts.purchasedMwh != null) q.set('purchased_mwh', String(opts.purchasedMwh))
    if (opts.residualFactor != null) q.set('residual_factor', String(opts.residualFactor))
    return request<GreenLedgerTotals>(`/green-certificates?${q.toString()}`)
  },
  /** Requires data.upload. */
  addCertificate: (input: GreenCertificateInput) =>
    request<{ certificate: GreenCertificate }>('/green-certificates', { method: 'POST', body: JSON.stringify({ kind: 'eac', ...input }) }),
  updateCertificate: (id: string, patch: Partial<GreenCertificateInput>) =>
    request<{ certificate: GreenCertificate }>(`/green-certificates?kind=eac&id=${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(patch) }),
  removeCertificate: (id: string) =>
    request<{ ok: true }>(`/green-certificates?kind=eac&id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  addCredit: (input: CarbonCreditInput) =>
    request<{ credit: CarbonCredit }>('/green-certificates', { method: 'POST', body: JSON.stringify({ kind: 'credit', ...input }) }),
  updateCredit: (id: string, patch: Partial<CarbonCreditInput>) =>
    request<{ credit: CarbonCredit }>(`/green-certificates?kind=credit&id=${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(patch) }),
  removeCredit: (id: string) =>
    request<{ ok: true }>(`/green-certificates?kind=credit&id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
}

// ── Invitations, setup checklist, platform console (tenancy & onboarding) ──

export type InvitationStatus = 'pending' | 'expired' | 'accepted' | 'revoked'

export interface InvitationLookup {
  status: InvitationStatus | 'suspended'
  email: string
  name: string | null
  orgName: string
  orgNameZh: string | null
  market: 'cn' | 'global'
  roleSlug: string | null
  roleName: string | null
  roleNameZh: string | null
  entityName: string | null
  expiresAt: string
  locale: string | null
}

export interface Invitation {
  id: string
  email: string
  name: string | null
  kind: 'member' | 'first_admin'
  status: InvitationStatus
  roleId: string | null
  roleSlug: string | null
  roleName: string | null
  entityId: string | null
  entityName: string | null
  locale: string | null
  invitedByName: string | null
  createdAt: string
  expiresAt: string
  lastSentAt: string | null
  sendCount: number
  acceptedAt: string | null
}

export interface NewInvitation { email: string; name: string; roleId: string; entityId?: string | null; locale?: 'en' | 'zh' | null }
export interface InvitationLink { id: string; email: string; inviteUrl: string; delivered: boolean }

export const invitations = {
  list: () => request<Invitation[]>('/invitations'),
  create: (rows: NewInvitation[]) =>
    request<{ invitations: InvitationLink[]; emailConfigured: boolean }>('/invitations', { method: 'POST', body: JSON.stringify({ invitations: rows }) }),
  resend: (id: string) =>
    request<{ invitation: Invitation; inviteUrl: string; delivered: boolean }>(`/invitations?action=resend&id=${encodeURIComponent(id)}`, { method: 'POST' }),
  revoke: (id: string) =>
    request<{ invitation: Invitation }>(`/invitations?action=revoke&id=${encodeURIComponent(id)}`, { method: 'POST' }),
}

export type SetupStepKey = 'profile' | 'entities' | 'period' | 'roles' | 'invite' | 'assign' | 'kickoff'
export interface SetupStepState { key: SetupStepKey; done: boolean; missing: string[]; counts?: Record<string, number> }
export interface OrgProfile {
  name: string; nameZh: string | null; legalName: string | null; legalNameZh: string | null
  uscc: string | null; stockCodeA: string | null; stockCodeH: string | null; listingVenue: string | null
  industry: string | null; consolidationMethod: string | null; country: string | null
}
export interface SetupPeriod { id: string; frameworkId: string; year: number; label: string; status: string; startDate: string | null; endDate: string | null; submissionDeadline: string | null }
export interface SetupChecklistState {
  orgId: string
  market: 'cn' | 'global'
  steps: SetupStepState[]
  completed: number
  total: number
  readyForKickoff: boolean
  kickoffAt: string | null
  kickoffYear: number | null
  year: number | null
  profile: OrgProfile
  licensedFrameworks: string[] | null
  enabledFrameworks: string[]
  availableFrameworks: string[]
  periods: SetupPeriod[]
  notified?: number
}

export interface SetupQuestion {
  id: string; section: string; subsection: string; subsection_zh?: string | null
  gri_code: string; line_item: string; line_item_zh?: string | null; unit: string | null
}

export const setupChecklist = {
  get: () => request<SetupChecklistState>('/setup-checklist'),
  /** One row per (code, line item) of a framework's questionnaire — for the assign step. */
  questions: (frameworkId: string) => request<SetupQuestion[]>(`/org?view=questions&framework_id=${encodeURIComponent(frameworkId)}`),
  saveProfile: (p: Omit<OrgProfile, 'country'> & { country?: string | null }) =>
    request<SetupChecklistState>('/setup-checklist', { method: 'POST', body: JSON.stringify({ action: 'profile', ...p }) }),
  savePeriod: (p: { year: number; startDate: string; endDate: string; submissionDeadline: string; frameworks: string[] }) =>
    request<SetupChecklistState>('/setup-checklist', { method: 'POST', body: JSON.stringify({ action: 'period', ...p }) }),
  confirmRoles: () => request<SetupChecklistState>('/setup-checklist', { method: 'POST', body: JSON.stringify({ action: 'confirm-roles' }) }),
  kickoff: () => request<SetupChecklistState>('/setup-checklist', { method: 'POST', body: JSON.stringify({ action: 'kickoff' }) }),
}

export interface SupportGrant {
  id: string; operator_email: string; reason: string; duration_minutes: number
  status: 'pending' | 'approved' | 'denied' | 'revoked'
  requested_at: string; decided_at: string | null; expires_at: string | null; active?: boolean; decided_by_name?: string | null
}

export const supportAccess = {
  list: () => request<SupportGrant[]>('/support-access'),
  decide: (id: string, action: 'approve' | 'deny' | 'revoke') =>
    request<SupportGrant>(`/support-access?action=${action}&id=${encodeURIComponent(id)}`, { method: 'POST' }),
}

export interface TenantSummary {
  id: string; name: string; nameZh: string | null; legalName: string | null; legalNameZh: string | null; slug: string
  status: 'active' | 'suspended'; plan: 'trial' | 'standard' | 'enterprise'; region: string; market: 'cn' | 'global'; residency: string | null
  seatLimit: number | null; uscc: string | null; licensedFrameworks: string[] | null
  createdAt: string; provisionedAt: string | null; suspendedAt: string | null; suspendedReason: string | null
  members: number; admins: number; pendingInvites: number; expiredInvites: number; lastActivity: string | null; kickoffAt: string | null
  setup?: { completed: number; total: number; kickedOff: boolean }
  health?: string[]
}
export interface TenantDetail extends Omit<TenantSummary, 'setup'> {
  setup: { steps: Array<{ key: SetupStepKey; done: boolean }>; completed: number; total: number; kickoffAt: string | null } | null
  adminInvitations: Array<{ id: string; email: string; name: string | null; status: InvitationStatus; expires_at: string; created_at: string; accepted_at: string | null; send_count: number }>
  supportGrants: Array<SupportGrant & { active: boolean }>
  audit: Array<{ id: string; operator_email: string; action: string; details: Record<string, unknown>; created_at: string }>
}
export interface ProvisionInput {
  name: string; nameZh?: string | null; legalName?: string | null; legalNameZh?: string | null; uscc?: string | null
  market: 'cn' | 'global'; region: string; plan: 'trial' | 'standard' | 'enterprise'; seatLimit?: number | null
  frameworks: string[]; admin: { name: string; email: string; locale?: 'en' | 'zh' | null }
}
export interface OperatorAuditRow { id: string; operator_email: string; action: string; target_org_id: string | null; target_name: string | null; details: Record<string, unknown>; created_at: string }

export const platform = {
  meta: () => request<{ regions: string[]; allRegions: string[]; frameworks: string[]; plans: string[]; inviteTtlDays: number }>('/platform/tenants?view=meta'),
  tenants: () => request<TenantSummary[]>('/platform/tenants'),
  tenant: (id: string) => request<TenantDetail>(`/platform/tenants?id=${encodeURIComponent(id)}`),
  audit: () => request<OperatorAuditRow[]>('/platform/tenants?view=audit'),
  provision: (input: ProvisionInput) =>
    request<{ tenant: TenantSummary; invitation: { id: string; email: string; inviteUrl: string; expiresAt: string; delivered: boolean } }>('/platform/tenants', { method: 'POST', body: JSON.stringify(input) }),
  suspend: (id: string, reason: string) =>
    request<TenantSummary>(`/platform/tenants?id=${encodeURIComponent(id)}&action=suspend`, { method: 'POST', body: JSON.stringify({ reason }) }),
  reactivate: (id: string) =>
    request<TenantSummary>(`/platform/tenants?id=${encodeURIComponent(id)}&action=reactivate`, { method: 'POST', body: JSON.stringify({}) }),
  resendAdminInvite: (id: string) =>
    request<{ email: string; inviteUrl: string; expiresAt: string; delivered: boolean }>(`/platform/tenants?id=${encodeURIComponent(id)}&action=resend-invite`, { method: 'POST', body: JSON.stringify({}) }),
  requestSupport: (id: string, reason: string, minutes: number) =>
    request<{ id: string; status: string }>(`/platform/tenants?id=${encodeURIComponent(id)}&action=request-support`, { method: 'POST', body: JSON.stringify({ reason, minutes }) }),
  supportSnapshot: (id: string) =>
    request<{ grant: { id: string; expires_at: string }; setup: SetupChecklistState; entities: Array<{ id: string; parent_id: string | null; type: string; name: string }>; members: Array<{ name: string; email: string; is_active: boolean; roles: string[] }>; invitations: Invitation[] }>(`/platform/tenants?id=${encodeURIComponent(id)}&view=support`),
}
