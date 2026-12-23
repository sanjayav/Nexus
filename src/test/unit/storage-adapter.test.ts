/**
 * File storage adapter (server/platform/storage.ts) against a mocked Supabase Storage
 * REST API, plus the evidence type rules (server/collection/evidence.ts). No network.
 */
import { describe, it, expect } from 'vitest'
import {
  BUCKETS,
  EVIDENCE_MAX_BYTES,
  EVIDENCE_MIME_TYPES,
  StorageError,
  StorageNotConfiguredError,
  SupabaseStorage,
  evidenceObjectPath,
  getStorage,
  readStoredBytes,
  reportPdfObjectPath,
  storageMode,
} from '../../../server/platform/storage'
import { resolveEvidenceType, isEvidenceType } from '../../../server/collection/evidence'
import { EVIDENCE_MAX_BYTES as CLIENT_MAX, EVIDENCE_TYPES as CLIENT_TYPES } from '../../components/value-entry/persist'

const URL_ = 'https://abcdefghijklmnop.supabase.co'
const KEY = 'service-role-key-for-tests'
const ORG = '11111111-1111-4111-8111-111111111111'
const ASSIGNMENT = '22222222-2222-4222-8222-222222222222'
const EVIDENCE = '33333333-3333-4333-8333-333333333333'

interface Seen {
  url: string
  method: string
  headers: Record<string, string>
  body: unknown
}

function mockFetch(reply: (req: Seen) => Response | Promise<Response>) {
  const seen: Seen[] = []
  const f = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const req: Seen = {
      url: String(input),
      method: init.method ?? 'GET',
      headers: Object.fromEntries(
        Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]),
      ),
      body: init.body,
    }
    seen.push(req)
    return reply(req)
  }) as typeof fetch
  return { f, seen }
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const store = (f: typeof fetch) => new SupabaseStorage({ url: URL_, serviceRoleKey: KEY, fetch: f })

describe('storageMode / getStorage', () => {
  it('uses the database when Supabase is not configured, Supabase when it fully is', () => {
    expect(storageMode({})).toBe('database')
    expect(getStorage({})).toBeNull()
    expect(storageMode({ SUPABASE_URL: URL_, SUPABASE_SERVICE_ROLE_KEY: KEY })).toBe('supabase')
    expect(getStorage({ SUPABASE_URL: URL_, SUPABASE_SERVICE_ROLE_KEY: KEY })).toBeInstanceOf(SupabaseStorage)
  })

  it('refuses half a configuration instead of silently falling back', () => {
    expect(() => storageMode({ SUPABASE_URL: URL_ })).toThrow(/both/)
    expect(() => storageMode({ SUPABASE_SERVICE_ROLE_KEY: KEY })).toThrow(/both/)
  })

  it('rejects a SUPABASE_URL that is not a URL', () => {
    expect(() => new SupabaseStorage({ url: 'nope', serviceRoleKey: KEY })).toThrow(/SUPABASE_URL/)
  })
})

describe('object keys', () => {
  it('always start with the organisation', () => {
    expect(evidenceObjectPath(ORG, ASSIGNMENT, EVIDENCE)).toBe(`org/${ORG}/assignments/${ASSIGNMENT}/${EVIDENCE}`)
    expect(reportPdfObjectPath(ORG, EVIDENCE)).toBe(`org/${ORG}/reports/${EVIDENCE}.pdf`)
  })

  it('refuses traversal and odd characters before any request is made', async () => {
    const { f, seen } = mockFetch(() => json(200, {}))
    await expect(store(f).download('evidence', 'org/../other/x')).rejects.toMatchObject({ code: 'invalid_path' })
    await expect(store(f).download('evidence', '/abs')).rejects.toMatchObject({ code: 'invalid_path' })
    await expect(store(f).upload('evidence', 'a b', Buffer.from('x'), 'text/csv')).rejects.toMatchObject({
      code: 'invalid_path',
    })
    expect(seen).toHaveLength(0)
  })
})

describe('SupabaseStorage — REST calls', () => {
  it('uploads with the service key, the content type and no overwrite', async () => {
    const { f, seen } = mockFetch(() => json(200, { Key: 'evidence/x', Id: 'id' }))
    await store(f).upload(
      'evidence',
      evidenceObjectPath(ORG, ASSIGNMENT, EVIDENCE),
      Buffer.from('%PDF-1'),
      'application/pdf',
    )
    expect(seen[0].method).toBe('POST')
    expect(seen[0].url).toBe(`${URL_}/storage/v1/object/evidence/org/${ORG}/assignments/${ASSIGNMENT}/${EVIDENCE}`)
    expect(seen[0].headers).toMatchObject({
      apikey: KEY,
      authorization: `Bearer ${KEY}`,
      'content-type': 'application/pdf',
      'x-upsert': 'false',
    })
    expect(Buffer.from(seen[0].body as Uint8Array).toString()).toBe('%PDF-1')
  })

  it('maps a duplicate key (HTTP 400 carrying statusCode 409) to StorageError exists', async () => {
    const { f } = mockFetch(() =>
      json(400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' }),
    )
    const err = await store(f)
      .upload('evidence', 'org/a/b', Buffer.from('x'), 'text/csv')
      .catch((e: unknown) => e)
    expect(err).toBeInstanceOf(StorageError)
    expect(err).toMatchObject({ code: 'exists', status: 409 })
  })

  it('maps size and MIME rejections from the bucket rules', async () => {
    const big = mockFetch(() =>
      json(400, {
        statusCode: '413',
        error: 'Payload too large',
        message: 'The object exceeded the maximum allowed size',
      }),
    )
    await expect(store(big.f).upload('evidence', 'org/a/b', Buffer.from('x'), 'text/csv')).rejects.toMatchObject({
      code: 'too_large',
    })
    const mime = mockFetch(() =>
      json(400, { statusCode: '415', error: 'invalid_mime_type', message: 'mime type text/html is not supported' }),
    )
    await expect(store(mime.f).upload('evidence', 'org/a/b', Buffer.from('x'), 'text/html')).rejects.toMatchObject({
      code: 'unsupported_type',
    })
  })

  it('downloads bytes and content type; a missing object is not_found', async () => {
    const ok = mockFetch(
      () => new Response(Buffer.from('a,b\n1,2'), { status: 200, headers: { 'content-type': 'text/csv' } }),
    )
    const obj = await store(ok.f).download('evidence', 'org/a/b')
    expect(obj.bytes.toString()).toBe('a,b\n1,2')
    expect(obj.contentType).toBe('text/csv')
    expect(ok.seen[0]).toMatchObject({ method: 'GET', url: `${URL_}/storage/v1/object/evidence/org/a/b` })

    const missing = mockFetch(() => json(400, { statusCode: '404', error: 'not_found', message: 'Object not found' }))
    await expect(store(missing.f).download('evidence', 'org/a/b')).rejects.toMatchObject({
      code: 'not_found',
      status: 404,
    })
  })

  it('deletes by prefix list and skips the call for an empty list', async () => {
    const { f, seen } = mockFetch(() => json(200, []))
    await store(f).remove('report-artifacts', [])
    expect(seen).toHaveLength(0)
    await store(f).remove('report-artifacts', ['org/a/reports/x.pdf'])
    expect(seen[0]).toMatchObject({ method: 'DELETE', url: `${URL_}/storage/v1/object/report-artifacts` })
    expect(JSON.parse(String(seen[0].body))).toEqual({ prefixes: ['org/a/reports/x.pdf'] })
  })

  it('signs a short-lived download URL, optionally as a named attachment', async () => {
    const { f, seen } = mockFetch(() => json(200, { signedURL: '/object/sign/evidence/org/a/b?token=abc' }))
    const url = await store(f).signedDownloadUrl('evidence', 'org/a/b', { expiresIn: 60, downloadAs: '电网电费单.pdf' })
    expect(seen[0]).toMatchObject({ method: 'POST', url: `${URL_}/storage/v1/object/sign/evidence/org/a/b` })
    expect(JSON.parse(String(seen[0].body))).toEqual({ expiresIn: 60 })
    const u = new URL(url)
    expect(u.origin + u.pathname).toBe(`${URL_}/storage/v1/object/sign/evidence/org/a/b`)
    expect(u.searchParams.get('token')).toBe('abc')
    expect(u.searchParams.get('download')).toBe('电网电费单.pdf')
  })

  it('signs an upload URL for exactly one key', async () => {
    const { f, seen } = mockFetch(() => json(200, { url: '/object/upload/sign/evidence/org/a/b?token=up-1' }))
    const out = await store(f).signedUploadUrl('evidence', 'org/a/b')
    expect(seen[0]).toMatchObject({ method: 'POST', url: `${URL_}/storage/v1/object/upload/sign/evidence/org/a/b` })
    expect(seen[0].headers['x-upsert']).toBe('false')
    expect(out).toEqual({ url: `${URL_}/storage/v1/object/upload/sign/evidence/org/a/b?token=up-1`, token: 'up-1' })
  })

  it('reports an unreachable service as unavailable and a rejected key as a 503, never the key itself', async () => {
    const down = mockFetch(() => {
      throw new TypeError('fetch failed')
    })
    await expect(store(down.f).download('evidence', 'org/a/b')).rejects.toMatchObject({
      code: 'unavailable',
      status: 503,
    })
    const denied = mockFetch(() =>
      json(403, { statusCode: '403', error: 'Unauthorized', message: 'Invalid Compact JWS' }),
    )
    const err = await store(denied.f)
      .download('evidence', 'org/a/b')
      .then(
        () => null,
        (e: unknown) => e as StorageError,
      )
    expect(err).toMatchObject({ code: 'unauthorized', status: 503 })
    expect(err?.message).not.toContain(KEY)
  })

  it('reads, creates and updates private buckets with their limits', async () => {
    const { f, seen } = mockFetch((req) =>
      req.method === 'GET'
        ? json(400, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' })
        : json(200, { name: 'evidence' }),
    )
    const s = store(f)
    expect(await s.getBucket('evidence')).toBeNull()
    await s.createBucket(BUCKETS.evidence)
    await s.updateBucket(BUCKETS['report-artifacts'])
    expect(JSON.parse(String(seen[1].body))).toEqual({
      id: 'evidence',
      name: 'evidence',
      public: false,
      file_size_limit: EVIDENCE_MAX_BYTES,
      allowed_mime_types: [...EVIDENCE_MIME_TYPES],
    })
    expect(seen[2]).toMatchObject({ method: 'PUT', url: `${URL_}/storage/v1/bucket/report-artifacts` })
    expect(JSON.parse(String(seen[2].body))).toMatchObject({ public: false, allowed_mime_types: ['application/pdf'] })
  })
})

describe('readStoredBytes', () => {
  it('returns in-row bytes without touching storage', async () => {
    expect((await readStoredBytes('evidence', { storagePath: null, bytes: Buffer.from('db') }, {}))?.toString()).toBe(
      'db',
    )
    expect(
      (await readStoredBytes('evidence', { storagePath: null, bytes: new Uint8Array([104, 105]) }, {}))?.toString(),
    ).toBe('hi')
    expect(await readStoredBytes('evidence', { storagePath: null, bytes: null }, {})).toBeNull()
  })

  it('fails closed when a row points at Supabase Storage on a deployment without it', async () => {
    await expect(readStoredBytes('evidence', { storagePath: 'org/a/b', bytes: null }, {})).rejects.toBeInstanceOf(
      StorageNotConfiguredError,
    )
  })
})

describe('evidence types (server/collection/evidence.ts)', () => {
  it('accepts the allow-list, infers a missing type from the extension, refuses everything else', () => {
    expect(resolveEvidenceType('bill.pdf', 'application/pdf')).toBe('application/pdf')
    expect(resolveEvidenceType('meter.csv', '')).toBe('text/csv')
    expect(resolveEvidenceType('ledger.XLSX', null)).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    expect(resolveEvidenceType('photo.jpeg', undefined)).toBe('image/jpeg')
    expect(resolveEvidenceType('page.html', 'text/html')).toBeNull()
    expect(resolveEvidenceType('evil.pdf', 'text/html')).toBeNull()
    expect(resolveEvidenceType('noext', null)).toBeNull()
    expect(resolveEvidenceType('data.csv', 'text/csv; charset=utf-8')).toBe('text/csv')
    expect(isEvidenceType('image/png')).toBe(true)
    expect(isEvidenceType('application/zip')).toBe(false)
  })

  it('the browser checks the same size limit and types as the server and the bucket', () => {
    expect(CLIENT_MAX).toBe(EVIDENCE_MAX_BYTES)
    expect(BUCKETS.evidence.fileSizeLimit).toBe(EVIDENCE_MAX_BYTES)
    expect([...CLIENT_TYPES].sort()).toEqual([...EVIDENCE_MIME_TYPES].sort())
  })
})
