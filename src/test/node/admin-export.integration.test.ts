/**
 * GET /api/admin/export — GDPR Art. 20 archive, against a real (throwaway)
 * Postgres with the demo seed. Checks the zip streams with a safe
 * Content-Disposition, holds the org's rows, never carries authentication
 * material, and stays inside the caller's organisation.
 *
 *   NEXUS_TEST_PG_URL=postgresql://<you>@localhost:5432/postgres npm run test:pg
 */
import { it, expect, beforeAll, afterAll } from 'vitest'
import { PassThrough } from 'node:stream'
import { inflateRawSync } from 'node:zlib'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { pgDescribe, createTestDb, invoke, type TestDb } from './pgHarness'

const DEMO_ORG = '00000000-0000-0000-0000-000000000001'
const CN_ORG = '00000000-0000-0000-0000-0000000c0001'
const ADMIN = { sub: '00000000-0000-0000-0000-000000000100', email: 'admin@aeiforo.com' }
const FM = { sub: '00000000-0000-0000-0000-000000000102', email: 'fm@aeiforo.com' }

let db: TestDb
const tokens: Record<string, string> = {}

/** Minimal zip reader (stored + deflate entries) over the central directory. */
function unzip(buf: Buffer): Map<string, string> {
  let eocd = buf.length - 22
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--
  if (eocd < 0) throw new Error('not a zip archive')
  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  const files = new Map<string, string>()
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10)
    const size = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const local = buf.readUInt32LE(p + 42)
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen)
    const dataStart = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
    const raw = buf.subarray(dataStart, dataStart + size)
    files.set(name, (method === 8 ? inflateRawSync(raw) : raw).toString('utf8'))
    p += 46 + nameLen + extraLen + commentLen
  }
  return files
}

/** Run the export with a streaming response; resolves once the archive is fully written. */
async function exportAs(
  bearer: string,
): Promise<{ statusCode: number; headers: Record<string, string>; bytes: Buffer; json: unknown }> {
  const { default: handler } = await import('../../../api/admin/export')
  const sink = new PassThrough()
  const chunks: Buffer[] = []
  sink.on('data', (c: Buffer) => chunks.push(c))
  const finished = new Promise<void>((resolve) => sink.on('finish', () => resolve()))
  const headers: Record<string, string> = {}
  let json: unknown
  const res = Object.assign(sink, {
    statusCode: 200,
    status(c: number) {
      res.statusCode = c
      return res
    },
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = v
      return res
    },
    getHeader(k: string) {
      return headers[k.toLowerCase()]
    },
    json(b: unknown) {
      json = b
      sink.end()
      return res
    },
  })
  const req = {
    method: 'GET',
    url: '/api/admin/export',
    query: {},
    headers: { authorization: `Bearer ${bearer}` },
    socket: { remoteAddress: '10.0.0.1' },
  }
  await handler(req as unknown as VercelRequest, res as unknown as VercelResponse)
  await finished
  return { statusCode: res.statusCode, headers, bytes: Buffer.concat(chunks), json }
}

pgDescribe('GET /api/admin/export (real Postgres)', () => {
  beforeAll(async () => {
    db = await createTestDb('export', { cn: true })
    const { signToken } = await import('../../../server/auth/tokens')
    tokens.admin = await signToken({ sub: ADMIN.sub, org: DEMO_ORG, email: ADMIN.email, org_region: 'us' })
    tokens.fm = await signToken({ sub: FM.sub, org: DEMO_ORG, email: FM.email, org_region: 'us' })
  }, 120_000)

  afterAll(async () => {
    await db?.close()
  })

  it('streams a zip of the organisation with a safe filename and no authentication material', async () => {
    // Another tenant's row that must not appear in the archive.
    await db.q(
      `INSERT INTO facilities (org_id, name, code, is_active) VALUES ($1, '绿源其他租户厂区', 'CN-OTHER-1', true)`,
      [CN_ORG],
    )
    const out = await exportAs(tokens.admin)
    expect(out.statusCode).toBe(200)
    expect(out.headers['content-type']).toBe('application/zip')
    expect(out.headers['cache-control']).toBe('no-store')
    expect(out.headers['content-disposition']).toMatch(
      /^attachment; filename="export_[\w-]+_\d{4}-\d{2}-\d{2}T[\d-]+Z\.zip"/,
    )

    const files = unzip(out.bytes)
    for (const name of [
      'manifest.json',
      'users.json',
      'facilities.json',
      'activity_data.json',
      'audit_log.json',
      'reports.json',
    ]) {
      expect(files.has(name), name).toBe(true)
    }
    const manifest = JSON.parse(files.get('manifest.json')!) as { org: { id: string }; schema_version: string }
    expect(manifest.org.id).toBe(DEMO_ORG)
    expect(manifest.schema_version).toBe('2026-05-export-v1')

    const users = JSON.parse(files.get('users.json')!) as Array<Record<string, unknown>>
    expect(users.length).toBeGreaterThan(0)
    expect(users.map((u) => u.email)).toContain(ADMIN.email)
    // The manifest names what is excluded; the data files must not carry it.
    const data = [...files]
      .filter(([name]) => name !== 'manifest.json')
      .map(([, text]) => text)
      .join('\n')
    expect(data).not.toMatch(/password_hash|mfa_secret|token_hash|key_hash/)
    expect(Object.keys(users[0]).sort()).toEqual([
      'created_at',
      'email',
      'external_id',
      'id',
      'is_active',
      'name',
      'preferred_framework_id',
      'scim_managed',
    ])
    expect(data).not.toContain('lvyuan.example')
    expect(data).not.toContain('绿源其他租户厂区')
    const facilities = JSON.parse(files.get('facilities.json')!) as Array<{ org_id?: string }>
    expect(facilities.every((f) => f.org_id === undefined || f.org_id === DEMO_ORG)).toBe(true)
  })

  it('needs admin.org and a session', async () => {
    const { default: handler } = await import('../../../api/admin/export')
    expect((await invoke(handler, { bearer: tokens.fm })).statusCode).toBe(403)
    expect((await invoke(handler, {})).statusCode).toBe(401)
  })
})
