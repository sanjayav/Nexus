/**
 * File storage for evidence files and published report PDFs.
 *
 * Two backends, chosen per deployment by environment:
 *   supabase   private Supabase Storage buckets, reached over the Storage REST
 *              API with SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY. Server side
 *              only: the service key never reaches the browser, buckets are
 *              private, and browsers only ever get short-lived signed URLs
 *              issued after the API's own permission checks.
 *   database   the bytes stay in the row (BYTEA). Used when the Supabase
 *              variables are unset: local development, CI, and deployments
 *              whose data must not leave their regional database (mainland).
 *
 * A row records where its bytes are: a storage path column set means the
 * object store, otherwise the BYTEA column. Rows written before the move keep
 * working after Supabase Storage is configured, and `readStoredBytes` reads
 * either. A row that points at the object store on a deployment without one
 * fails closed (StorageNotConfiguredError → 503), never silently empty.
 *
 * Data residency: SUPABASE_URL must be the Supabase project that also holds
 * DATABASE_URL, so files live in the same region as the rows that cite them.
 */
import { AppError, type ExposableError } from '../http/errors.js'

export type Bucket = 'evidence' | 'report-artifacts'

export interface BucketSpec {
  id: Bucket
  /** Bytes. Supabase rejects larger uploads, including uploads to a signed URL. */
  fileSizeLimit: number
  allowedMimeTypes: readonly string[]
}

/** Evidence accepted on an assignment (the client mirrors this list). */
export const EVIDENCE_MAX_BYTES = 5 * 1024 * 1024
export const EVIDENCE_MIME_TYPES = [
  'application/pdf',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'image/png',
  'image/jpeg',
] as const

/** Published report PDFs (CJK fonts are embedded, so allow generous headroom). */
export const REPORT_PDF_MAX_BYTES = 50 * 1024 * 1024

export const BUCKETS: Record<Bucket, BucketSpec> = {
  evidence: { id: 'evidence', fileSizeLimit: EVIDENCE_MAX_BYTES, allowedMimeTypes: EVIDENCE_MIME_TYPES },
  'report-artifacts': {
    id: 'report-artifacts',
    fileSizeLimit: REPORT_PDF_MAX_BYTES,
    allowedMimeTypes: ['application/pdf'],
  },
}

/** Lifetime of a signed download URL. Long enough to start a download, short enough not to be worth sharing. */
export const SIGNED_DOWNLOAD_TTL_SECONDS = 60
/** Supabase fixes signed upload URLs at two hours. */
export const SIGNED_UPLOAD_TTL_SECONDS = 2 * 60 * 60

export type StorageErrorCode =
  'not_found' | 'exists' | 'too_large' | 'unsupported_type' | 'unauthorized' | 'unavailable' | 'invalid_path'

export class StorageError extends Error implements ExposableError {
  readonly status: number
  readonly code: StorageErrorCode
  constructor(code: StorageErrorCode, message: string, status: number) {
    super(message)
    this.name = 'StorageError'
    this.code = code
    this.status = status
  }
  /** Public form (server/http/errors.ts): provider detail stays in the log. */
  toAppError(): AppError {
    const log = `storage ${this.code}: ${this.message}`
    switch (this.code) {
      case 'not_found':
        return new AppError(404, 'storage_not_found', { log })
      case 'too_large':
        return new AppError(413, 'too_large', { log })
      case 'unsupported_type':
        return new AppError(415, 'unsupported_type', { log })
      case 'invalid_path':
        return new AppError(400, 'invalid_input', { log })
      case 'exists':
        return new AppError(409, 'conflict', { log })
      default:
        return new AppError(503, 'storage_unavailable', { log })
    }
  }
}

/** A row's bytes are in Supabase Storage, but this deployment has no Supabase Storage configured. */
export class StorageNotConfiguredError extends Error implements ExposableError {
  constructor() {
    super(
      'This file is held in Supabase Storage, but SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set on this deployment.',
    )
    this.name = 'StorageNotConfiguredError'
  }
  toAppError(): AppError {
    return new AppError(503, 'storage_unavailable', { log: this.message })
  }
}

type Env = Record<string, string | undefined>
export type StorageMode = 'supabase' | 'database'

/** Which backend new files go to. Half a configuration is an error, not a silent fallback. */
export function storageMode(env: Env = process.env): StorageMode {
  const url = env.SUPABASE_URL?.trim()
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (url && key) return 'supabase'
  if (url || key) {
    throw new Error(
      'Set both SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for Supabase Storage, or neither to keep files in the database.',
    )
  }
  return 'database'
}

const SAFE_PATH = /^[A-Za-z0-9][A-Za-z0-9_.-]*(\/[A-Za-z0-9][A-Za-z0-9_.-]*)*$/

function assertPath(path: string): string {
  if (!SAFE_PATH.test(path) || path.includes('..') || path.length > 512) {
    throw new StorageError('invalid_path', `Invalid object path: ${path}`, 400)
  }
  return path.split('/').map(encodeURIComponent).join('/')
}

/** Object key of an evidence file. Tenant first, so a key always names its organisation. */
export function evidenceObjectPath(orgId: string, assignmentId: string, evidenceId: string): string {
  return `org/${orgId}/assignments/${assignmentId}/${evidenceId}`
}

/** Object key of a published report PDF. */
export function reportPdfObjectPath(orgId: string, artifactId: string): string {
  return `org/${orgId}/reports/${artifactId}.pdf`
}

/** Object key of an auditor's signed assurance statement (bucket 'report-artifacts'). */
export function assuranceStatementObjectPath(orgId: string, requestId: string): string {
  return `org/${orgId}/assurance/${requestId}.pdf`
}

/**
 * Object key of a statement the auditor uploaded directly (signed upload URL).
 * One key per attempt, so a second attempt never collides with an object the
 * first one left behind (the upload sweep removes that one).
 */
export function assuranceStatementUploadPath(orgId: string, requestId: string, uploadId: string): string {
  return `org/${orgId}/assurance/${requestId}-${uploadId}.pdf`
}

export interface StoredObject {
  bytes: Buffer
  contentType: string | null
}

export interface SupabaseStorageOptions {
  url: string
  serviceRoleKey: string
  fetch?: typeof fetch
  timeoutMs?: number
}

interface SupabaseErrorBody {
  statusCode?: string | number
  error?: string
  message?: string
}

/** Supabase Storage over its REST API (no SDK: five endpoints, plain fetch). */
export class SupabaseStorage {
  private readonly base: string
  private readonly key: string
  private readonly doFetch: typeof fetch
  private readonly timeoutMs: number

  constructor(opts: SupabaseStorageOptions) {
    let origin: URL
    try {
      origin = new URL(opts.url)
    } catch {
      throw new Error('SUPABASE_URL is not a valid URL (expected https://<project-ref>.supabase.co).')
    }
    this.base = `${origin.origin}/storage/v1`
    this.key = opts.serviceRoleKey
    this.doFetch = opts.fetch ?? fetch
    this.timeoutMs = opts.timeoutMs ?? 20_000
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return { apikey: this.key, authorization: `Bearer ${this.key}`, ...extra }
  }

  private async call(
    method: string,
    path: string,
    init: { body?: BodyInit; headers?: Record<string, string> } = {},
  ): Promise<Response> {
    let res: Response
    try {
      res = await this.doFetch(`${this.base}${path}`, {
        method,
        headers: this.headers(init.headers),
        body: init.body,
        signal: AbortSignal.timeout(this.timeoutMs),
      })
    } catch (e) {
      throw new StorageError(
        'unavailable',
        `Supabase Storage is unreachable: ${e instanceof Error ? e.message : String(e)}`,
        503,
      )
    }
    if (res.ok) return res
    throw await toStorageError(res)
  }

  private async json<T>(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<T> {
    const res = await this.call(method, path, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: body === undefined ? headers : { 'content-type': 'application/json', ...headers },
    })
    return (await res.json()) as T
  }

  /** Create an object. Never overwrites: an existing key is a StorageError('exists'). */
  async upload(bucket: Bucket, path: string, bytes: Buffer, contentType: string): Promise<void> {
    const key = assertPath(path)
    await this.call('POST', `/object/${bucket}/${key}`, {
      body: new Uint8Array(bytes),
      headers: { 'content-type': contentType, 'x-upsert': 'false', 'cache-control': 'max-age=3600' },
    })
  }

  async download(bucket: Bucket, path: string): Promise<StoredObject> {
    const key = assertPath(path)
    const res = await this.call('GET', `/object/${bucket}/${key}`)
    const bytes = Buffer.from(await res.arrayBuffer())
    return { bytes, contentType: res.headers.get('content-type') }
  }

  /** Delete objects. Missing keys are ignored, so a retry is safe. */
  async remove(bucket: Bucket, paths: string[]): Promise<void> {
    if (paths.length === 0) return
    for (const p of paths) assertPath(p)
    await this.json('DELETE', `/object/${bucket}`, { prefixes: paths })
  }

  /** A URL that reads one object for `expiresIn` seconds. `downloadAs` makes it an attachment with that name. */
  async signedDownloadUrl(
    bucket: Bucket,
    path: string,
    opts: { expiresIn?: number; downloadAs?: string } = {},
  ): Promise<string> {
    const key = assertPath(path)
    const out = await this.json<{ signedURL?: string; signedUrl?: string }>('POST', `/object/sign/${bucket}/${key}`, {
      expiresIn: opts.expiresIn ?? SIGNED_DOWNLOAD_TTL_SECONDS,
    })
    const rel = out.signedURL ?? out.signedUrl
    if (!rel) throw new StorageError('unavailable', 'Supabase Storage returned no signed URL', 502)
    const url = new URL(`${this.base}${rel.startsWith('/') ? rel : `/${rel}`}`)
    if (opts.downloadAs !== undefined) url.searchParams.set('download', opts.downloadAs)
    return url.toString()
  }

  /**
   * A URL the browser can PUT exactly one object to (this key only, no
   * overwrite). The bucket's size limit and MIME allow-list still apply.
   */
  async signedUploadUrl(bucket: Bucket, path: string): Promise<{ url: string; token: string }> {
    const key = assertPath(path)
    const out = await this.json<{ url?: string; token?: string }>(
      'POST',
      `/object/upload/sign/${bucket}/${key}`,
      undefined,
      { 'x-upsert': 'false' },
    )
    if (!out.url) throw new StorageError('unavailable', 'Supabase Storage returned no signed upload URL', 502)
    const url = new URL(`${this.base}${out.url.startsWith('/') ? out.url : `/${out.url}`}`)
    const token = out.token ?? url.searchParams.get('token')
    if (!token)
      throw new StorageError('unavailable', 'Supabase Storage returned a signed upload URL without a token', 502)
    return { url: url.toString(), token }
  }

  // ── Buckets (scripts/supabase-setup.ts) ──────────────────────────────────

  async getBucket(id: Bucket): Promise<{
    id: string
    public: boolean
    file_size_limit: number | null
    allowed_mime_types: string[] | null
  } | null> {
    try {
      return await this.json('GET', `/bucket/${id}`)
    } catch (e) {
      if (e instanceof StorageError && e.code === 'not_found') return null
      throw e
    }
  }

  async createBucket(spec: BucketSpec): Promise<void> {
    await this.json('POST', '/bucket', bucketBody(spec))
  }

  async updateBucket(spec: BucketSpec): Promise<void> {
    await this.json('PUT', `/bucket/${spec.id}`, bucketBody(spec))
  }
}

function bucketBody(spec: BucketSpec) {
  return {
    id: spec.id,
    name: spec.id,
    public: false,
    file_size_limit: spec.fileSizeLimit,
    allowed_mime_types: [...spec.allowedMimeTypes],
  }
}

/** Map a Storage error response (its JSON carries the real status in `statusCode`) to a StorageError. */
async function toStorageError(res: Response): Promise<StorageError> {
  let body: SupabaseErrorBody = {}
  try {
    body = (await res.json()) as SupabaseErrorBody
  } catch {
    /* not JSON */
  }
  const inner = Number(body.statusCode) || res.status
  const text = `${body.error ?? ''} ${body.message ?? ''}`.trim() || res.statusText || `HTTP ${res.status}`
  if (inner === 404 || /not.?found/i.test(text)) return new StorageError('not_found', `Supabase Storage: ${text}`, 404)
  if (inner === 409 || /duplicate|already exists/i.test(text))
    return new StorageError('exists', `Supabase Storage: ${text}`, 409)
  if (inner === 413 || /too large|exceeded the maximum/i.test(text))
    return new StorageError('too_large', `Supabase Storage: ${text}`, 413)
  if (inner === 415 || /mime type/i.test(text))
    return new StorageError('unsupported_type', `Supabase Storage: ${text}`, 415)
  if (inner === 401 || inner === 403)
    return new StorageError('unauthorized', `Supabase Storage rejected the service key: ${text}`, 503)
  return new StorageError('unavailable', `Supabase Storage error ${inner}: ${text}`, 502)
}

let cached: { url: string; key: string; store: SupabaseStorage } | null = null

/** The Supabase store for this deployment, or null when files stay in the database. */
export function getStorage(env: Env = process.env): SupabaseStorage | null {
  if (storageMode(env) === 'database') return null
  const url = env.SUPABASE_URL!.trim()
  const key = env.SUPABASE_SERVICE_ROLE_KEY!.trim()
  if (!cached || cached.url !== url || cached.key !== key)
    cached = { url, key, store: new SupabaseStorage({ url, serviceRoleKey: key }) }
  return cached.store
}

/** The store, or StorageNotConfiguredError — for rows that already point at it. */
export function requireStorage(env: Env = process.env): SupabaseStorage {
  const store = getStorage(env)
  if (!store) throw new StorageNotConfiguredError()
  return store
}

/** A row's bytes, wherever they live. Null when the row has neither (legacy metadata-only rows). */
export async function readStoredBytes(
  bucket: Bucket,
  row: { storagePath: string | null | undefined; bytes: Buffer | Uint8Array | null | undefined },
  env: Env = process.env,
): Promise<Buffer | null> {
  if (row.storagePath) return (await requireStorage(env).download(bucket, row.storagePath)).bytes
  if (!row.bytes) return null
  return Buffer.isBuffer(row.bytes) ? row.bytes : Buffer.from(row.bytes)
}

/** Best-effort cleanup of an object whose row was never written (or was deleted). Logged, never thrown. */
export async function discardObject(store: SupabaseStorage, bucket: Bucket, path: string, why: string): Promise<void> {
  try {
    await store.remove(bucket, [path])
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error(`[storage] could not delete ${bucket}/${path} (${why}):`, e instanceof Error ? e.message : e)
  }
}
