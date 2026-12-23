/**
 * The ONE HTTP client of the SPA. Every call to the Nexus API goes through
 * `request()` (JSON) or `requestBlob()` / `downloadFile()` (files):
 *
 *   const rows = await request<Row[]>('/org?view=entities')
 *   await request('/org', { method: 'POST', json: { action: 'add-entity', … } })
 *   await request<Out>('/reports', { query: { view: 'list', year: 2026 } })
 *   await request<Pub>('/reports', { auth: false, query: { view: 'public', token } })   // public endpoint
 *
 * What it does for every call:
 *   • `path` is relative to /api (always starts with "/", never with "/api").
 *   • Accept-Language from the UI language, so server text (errors, AI
 *     answers, emails) follows the user.
 *   • Authorization from the session module (src/lib/session) unless `auth: false`.
 *   • 30 s timeout (`timeoutMs`), and up to 2 retries with backoff for
 *     idempotent GET/HEAD on network failure or 502/503/504. Never retries
 *     writes and never retries a 4xx.
 *   • Any non-2xx becomes an `ApiError { status, code, message, requestId, details }`
 *     parsed from the server's one error contract (server/http/errors.ts).
 *     Network failure → status 0 / code `network_error`; timeout → `timeout`.
 *   • 401 on an authenticated call: one silent refresh (POST /api/auth/refresh)
 *     and one replay; if that fails the session ends (`endSession('expired')`)
 *     and the AuthProvider sends the user to /login?expired=1.
 *     Tokens close to expiry are refreshed in the background before they lapse.
 *   • 402 `trial_expired`: the workspace is read-only. The ApiError is thrown
 *     as usual AND a `trial_expired` event is emitted — subscribe with
 *     `onHttpEvent('trial_expired', …)` to show the read-only notice.
 *   • 403 `demo_read_only`: the shared public demo refused a write. Thrown as
 *     usual AND a `demo_read_only` event is emitted (the "start your trial" dialog).
 *   • 5xx is reported to Sentry with the requestId (no-op without a DSN).
 *
 * Raw `fetch` is allowed only in this folder. The single exception outside
 * the API is `uploadToSignedUrl()` (a signed Storage URL, no auth header).
 */
import i18next from 'i18next'
import { REFRESH_WHEN_SECONDS_LEFT, sessionTokenDto } from '../../../shared/contracts/auth'
import { captureError } from '../sentry'
import { endSession, getToken, setToken, tokenExpiresAt } from '../session/session'

export const API_BASE = '/api'

const DEFAULT_TIMEOUT_MS = 30_000
const GET_RETRIES = 2
const RETRY_STATUSES = new Set([502, 503, 504])
/** Refresh the session in the background once it has less than this left (shared/contracts/auth). */
const REFRESH_WINDOW_MS = REFRESH_WHEN_SECONDS_LEFT * 1000

// ─── Errors ──────────────────────────────────────────────────────────────────

export interface ApiErrorInit {
  status: number
  code: string
  message: string
  requestId?: string | null
  details?: Record<string, unknown>
}

/**
 * A failed API call. Branch on `code` (stable, snake_case); show `message`
 * (already in the user's language). `details` carries the rest of the error
 * body (e.g. `failures`, `current`, `retryAfter`, `attemptsLeft`, `fields`).
 */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly requestId: string | null
  readonly details: Record<string, unknown>

  constructor(init: ApiErrorInit) {
    super(init.message)
    this.name = 'ApiError'
    this.status = init.status
    this.code = init.code
    this.requestId = init.requestId ?? null
    this.details = init.details ?? {}
  }

  /** True for any 4xx — the request itself was refused; retrying will not help. */
  get isClientError(): boolean {
    return this.status >= 400 && this.status < 500
  }
}

export function isApiError(err: unknown): err is ApiError {
  return err instanceof ApiError
}

/** The server's error code, or null when `err` is not an ApiError. */
export function errorCode(err: unknown): string | null {
  return err instanceof ApiError ? err.code : null
}

/** True when an integration (AI provider, email, SSO…) is not configured on this deployment (503). */
export function isUnconfiguredError(err: unknown): err is ApiError {
  if (!(err instanceof ApiError) || err.status !== 503) return false
  return (
    err.code === 'unconfigured' || err.code.endsWith('_not_configured') || /not configured|_API_KEY/i.test(err.message)
  )
}

/** A user-facing message for any thrown value (ApiError messages are already localised). */
export function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message
  if (typeof err === 'string' && err) return err
  return i18next.t('http.error.unknown')
}

function defaultCode(status: number): string {
  switch (status) {
    case 400:
      return 'invalid_input'
    case 401:
      return 'unauthorized'
    case 402:
      return 'payment_required'
    case 403:
      return 'forbidden'
    case 404:
      return 'not_found'
    case 409:
      return 'conflict'
    case 413:
      return 'too_large'
    case 429:
      return 'rate_limited'
    default:
      return status >= 500 ? 'server_error' : `http_${status}`
  }
}

async function errorFromResponse(res: Response): Promise<ApiError> {
  let body: Record<string, unknown> = {}
  try {
    const text = await res.text()
    if (text) {
      const parsed: unknown = JSON.parse(text)
      body =
        parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : { error: String(parsed) }
    }
  } catch {
    /* non-JSON error page (proxy, gateway) — fall back to the status */
  }
  const { error, code, requestId, ...details } = body
  return new ApiError({
    status: res.status,
    code: typeof code === 'string' && code ? code : defaultCode(res.status),
    message: typeof error === 'string' && error ? error : i18next.t('http.error.status', { status: res.status }),
    requestId: typeof requestId === 'string' ? requestId : res.headers.get('x-request-id'),
    details,
  })
}

// ─── Events ──────────────────────────────────────────────────────────────────

export interface HttpEventMap {
  /** A write was refused because the workspace's free trial has ended (402). */
  trial_expired: { trialEndsAt: string | null; requestId: string | null }
  /** A write was refused because this is the shared, read-only public demo (403). */
  demo_read_only: { requestId: string | null }
}
type HttpEventName = keyof HttpEventMap
type Listener<K extends HttpEventName> = (payload: HttpEventMap[K]) => void

const eventListeners: { [K in HttpEventName]: Set<Listener<K>> } = {
  trial_expired: new Set(),
  demo_read_only: new Set(),
}

/** Subscribe to a client-wide HTTP event. Returns the unsubscribe function. */
export function onHttpEvent<K extends HttpEventName>(name: K, listener: Listener<K>): () => void {
  eventListeners[name].add(listener)
  return () => {
    eventListeners[name].delete(listener)
  }
}

function emit<K extends HttpEventName>(name: K, payload: HttpEventMap[K]): void {
  for (const l of [...eventListeners[name]]) l(payload)
}

// ─── Language ────────────────────────────────────────────────────────────────

/**
 * BCP-47 tag for the UI language. Sent as X-UI-Language (and Accept-Language):
 * the server answers in the language on screen, ahead of the saved
 * users.locale, so switching language never leaves server text behind.
 */
export function currentLanguageTag(): string {
  let lng = i18next.language || ''
  if (!lng) {
    try {
      lng = localStorage.getItem('aeiforo_lng') ?? ''
    } catch {
      lng = ''
    }
  }
  return lng.startsWith('zh') ? 'zh-CN' : 'en'
}

/** Request headers that tell the server which language the screen is in. */
export function languageHeaders(): Record<string, string> {
  const tag = currentLanguageTag()
  return { 'Accept-Language': tag, 'X-UI-Language': tag }
}

// ─── Session refresh ─────────────────────────────────────────────────────────

let refreshInFlight: Promise<boolean> | null = null
let refreshUnsupported = false
let lastBackgroundRefresh = 0

/**
 * Exchange the current (still valid) session token for a fresh one via
 * POST /api/auth/refresh. Single-flight: concurrent callers share one call.
 * Resolves false when there is no token, the server refuses, or the
 * endpoint is not deployed.
 */
export function refreshSession(): Promise<boolean> {
  if (refreshUnsupported) return Promise.resolve(false)
  if (refreshInFlight) return refreshInFlight
  const token = getToken()
  if (!token) return Promise.resolve(false)
  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, ...languageHeaders() },
      })
      if (res.status === 404 || res.status === 405) {
        refreshUnsupported = true
        return false
      }
      if (!res.ok) return false
      const parsed = sessionTokenDto.safeParse(await res.json())
      if (!parsed.success || !parsed.data.token) return false
      const body = parsed.data
      // Another tab may have signed out meanwhile: only replace the token we sent.
      if (getToken() === token) setToken(body.token)
      return true
    } catch {
      return false
    } finally {
      refreshInFlight = null
    }
  })()
  return refreshInFlight
}

function refreshIfExpiringSoon(): void {
  const exp = tokenExpiresAt()
  if (exp == null) return
  const left = exp - Date.now()
  if (left <= 0 || left > REFRESH_WINDOW_MS) return
  if (Date.now() - lastBackgroundRefresh < 60_000) return
  lastBackgroundRefresh = Date.now()
  void refreshSession()
}

// ─── Requests ────────────────────────────────────────────────────────────────

type QueryValue = string | number | boolean | null | undefined

export interface RequestOptions extends Omit<RequestInit, 'body' | 'signal'> {
  /** Raw body (string, FormData, Blob…). Strings are sent as JSON. Prefer `json`. */
  body?: BodyInit | null
  /** Serialised with JSON.stringify and sent as application/json. */
  json?: unknown
  /** Appended to the path; null/undefined values are skipped. */
  query?: Record<string, QueryValue>
  /** Abort signal (React Query passes one so unmounted queries are cancelled). */
  signal?: AbortSignal | null
  /** Default 30 000 ms. */
  timeoutMs?: number
  /** Retries for GET/HEAD on network failure / 502 / 503 / 504. Default 2; writes never retry. */
  retries?: number
  /** Send the session token and handle 401 as session expiry. Default true. */
  auth?: boolean
}

function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  if (!path.startsWith('/') || path.startsWith('/api/')) {
    throw new Error(`request(): path must be relative to ${API_BASE} and start with "/" (got "${path}")`)
  }
  let url = API_BASE + path
  if (query) {
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries(query)) if (v !== null && v !== undefined) qs.set(k, String(v))
    const s = qs.toString()
    if (s) url += (url.includes('?') ? '&' : '?') + s
  }
  return url
}

/**
 * One AbortSignal for "the caller cancelled OR the deadline passed". Built by
 * hand (not AbortSignal.any / .timeout) so older Chromium-based browsers
 * common in mainland China keep working.
 */
function withDeadline(ms: number, outer?: AbortSignal | null) {
  const ctrl = new AbortController()
  let expired = false
  const id = setTimeout(() => {
    expired = true
    ctrl.abort()
  }, ms)
  const onAbort = () => ctrl.abort()
  if (outer) {
    if (outer.aborted) ctrl.abort()
    else outer.addEventListener('abort', onAbort, { once: true })
  }
  return {
    signal: ctrl.signal,
    timedOut: () => expired,
    clear: () => {
      clearTimeout(id)
      outer?.removeEventListener('abort', onAbort)
    },
  }
}

const sleep = (ms: number, signal?: AbortSignal | null) =>
  new Promise<void>((resolve, reject) => {
    const id = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(id)
        const reason: unknown = signal.reason
        reject(reason instanceof Error ? reason : new DOMException('Aborted', 'AbortError'))
      },
      { once: true },
    )
  })

/**
 * Send one request with timeout, auth, retry and 401 refresh. Resolves with
 * the successful Response; throws ApiError for every failure.
 */
async function send(path: string, opts: RequestOptions): Promise<Response> {
  const {
    json,
    query,
    signal,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    retries,
    auth = true,
    headers: extra,
    body: rawBody,
    ...init
  } = opts
  const method = (init.method ?? 'GET').toUpperCase()
  const idempotent = method === 'GET' || method === 'HEAD'
  const maxRetries = idempotent ? (retries ?? GET_RETRIES) : 0
  const url = buildUrl(path, query)
  const body = json !== undefined ? JSON.stringify(json) : rawBody

  let replayedAfterRefresh = false
  for (let attempt = 0; ; attempt++) {
    const headers = new Headers(extra)
    for (const [k, v] of Object.entries(languageHeaders())) headers.set(k, v)
    if (typeof body === 'string' && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
    const token = auth ? getToken() : null
    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
      refreshIfExpiringSoon()
    }

    const deadline = withDeadline(timeoutMs, signal)
    let res: Response
    try {
      res = await fetch(url, { ...init, method, headers, body, signal: deadline.signal })
    } catch (err) {
      if (signal?.aborted) throw err // the caller cancelled: not an API failure
      const timedOut = deadline.timedOut()
      if (!timedOut && attempt < maxRetries) {
        await sleep(300 * 2 ** attempt + Math.random() * 200, signal)
        continue
      }
      throw new ApiError({
        status: 0,
        code: timedOut ? 'timeout' : 'network_error',
        message: i18next.t(timedOut ? 'http.error.timeout' : 'http.error.network', {
          seconds: Math.round(timeoutMs / 1000),
        }),
      })
    } finally {
      deadline.clear()
    }

    if (res.ok) return res

    if (RETRY_STATUSES.has(res.status) && attempt < maxRetries) {
      await sleep(300 * 2 ** attempt + Math.random() * 200, signal)
      continue
    }

    if (res.status === 401 && token && !path.startsWith('/auth/')) {
      if (!replayedAfterRefresh && (await refreshSession())) {
        replayedAfterRefresh = true
        attempt--
        continue
      }
      endSession('expired')
      throw new ApiError({ status: 401, code: 'session_expired', message: i18next.t('http.error.sessionExpired') })
    }

    const err = await errorFromResponse(res)
    if (err.status === 402 && err.code === 'trial_expired') {
      const trialEndsAt = err.details.trialEndsAt
      emit('trial_expired', {
        trialEndsAt: typeof trialEndsAt === 'string' ? trialEndsAt : null,
        requestId: err.requestId,
      })
    }
    if (err.status === 403 && err.code === 'demo_read_only') emit('demo_read_only', { requestId: err.requestId })
    if (err.status >= 500)
      captureError(err, { path, method, status: err.status, code: err.code, requestId: err.requestId })
    throw err
  }
}

/** JSON request. Resolves with the parsed body (undefined for 204 / empty bodies). */
export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const res = await send(path, opts)
  if (res.status === 204) return undefined as T
  const text = await res.text()
  if (!text) return undefined as T
  try {
    return JSON.parse(text) as T
  } catch {
    throw new ApiError({
      status: res.status,
      code: 'invalid_response',
      message: i18next.t('http.error.invalidResponse'),
    })
  }
}

/**
 * A response read as it arrives (server-sent events). Resolves once the
 * headers are in, with the same auth, refresh and ApiError handling as
 * `request()`; `timeoutMs` covers the wait for the headers only. The caller
 * reads `response.body` and stops by cancelling its reader.
 */
export function requestStream(path: string, opts: RequestOptions = {}): Promise<Response> {
  return send(path, opts)
}

/** A file response: the bytes plus the server's filename (Content-Disposition), if any. */
export async function requestBlob(
  path: string,
  opts: RequestOptions = {},
): Promise<{ blob: Blob; filename: string | null }> {
  const res = await send(path, opts)
  return { blob: await res.blob(), filename: filenameFrom(res.headers.get('Content-Disposition')) }
}

function filenameFrom(disposition: string | null): string | null {
  if (!disposition) return null
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(disposition)
  if (utf8) {
    try {
      return decodeURIComponent(utf8[1])
    } catch {
      /* fall through to the plain filename */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(disposition)
  return plain ? plain[1] : null
}

/** Hand a Blob to the browser as a download. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

/** Fetch a file from the API and save it (server filename wins over `fallbackName`). */
export async function downloadFile(path: string, fallbackName: string, opts: RequestOptions = {}): Promise<void> {
  const { blob, filename } = await requestBlob(path, opts)
  saveBlob(blob, filename ?? fallbackName)
}

/**
 * PUT a file to a pre-signed Storage upload URL (Supabase Storage). This is
 * the one call that leaves the API: no session token is sent, the URL itself
 * is the credential.
 */
export async function uploadToSignedUrl(url: string, file: Blob, contentType: string): Promise<void> {
  const deadline = withDeadline(5 * 60_000)
  let res: Response
  try {
    res = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': contentType, 'x-upsert': 'false' },
      body: file,
      signal: deadline.signal,
    })
  } catch {
    throw new ApiError({ status: 0, code: 'upload_failed', message: i18next.t('http.error.uploadFailed') })
  } finally {
    deadline.clear()
  }
  if (!res.ok)
    throw new ApiError({ status: res.status, code: 'upload_failed', message: i18next.t('http.error.uploadFailed') })
}
