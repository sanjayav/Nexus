/**
 * Who may draft and who may insert a draft (api/ai/draft.ts,
 * api/ai/insert-draft.ts, server/ai/repo.ts findDraft), through the HTTP
 * kernel with a scripted provider. SQL is recorded, never run.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { VercelRequest } from '@vercel/node'
import { makeFakeSql, mockRes, type FakeSql } from '../unit/fake-sql'
import { fakeProvider, okResult } from './ai-fakes'

let fakeSql: FakeSql
let permissions: string[] = []
let sub = 'user-1'

vi.mock('../../../server/platform/db', async (orig) => ({ ...(await orig<object>()), getDb: () => fakeSql }))
vi.mock('../../../server/auth/principal', async (orig) => {
  const { testPrincipal } = await import('../unit/fake-principal')
  return {
    ...(await orig<object>()),
    authenticate: async () => ({ ok: true as const, principal: testPrincipal({ org: 'org-a', sub, permissions }) }),
  }
})

import { setLlmProviderFactoryForTests } from '../../../server/ai/llm'
import { findDraft } from '../../../server/ai/repo'

const DRAFT_ID = '7b1e6f0a-3c2d-4e5f-8a9b-0c1d2e3f4a5b'
const SECTION_ID = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f'

beforeEach(() => {
  permissions = []
  sub = 'user-1'
  fakeSql = makeFakeSql(() => [])
})
afterEach(() => setLlmProviderFactoryForTests(null))

async function post(file: 'draft' | 'insert-draft', body: unknown) {
  const mod = file === 'draft' ? await import('../../../api/ai/draft') : await import('../../../api/ai/insert-draft')
  const res = mockRes()
  const req = {
    method: 'POST',
    url: `/api/ai/${file}`,
    query: {},
    body,
    headers: { 'accept-language': 'en' },
    socket: { remoteAddress: '203.0.113.7' },
  }
  await mod.default(req as unknown as VercelRequest, res)
  return res
}

describe('POST /api/ai/draft: who may draft', () => {
  const body = { section: 'Energy', reportingYear: 2026 }

  it('needs reports.view as well: the grounding is the organisation’s approved values', async () => {
    const fake = fakeProvider(okResult({ text: 'Draft.' }))
    setLlmProviderFactoryForTests(() => fake.provider)
    permissions = ['reports.author']
    const r = await post('draft', body)
    expect(r.statusCode).toBe(403)
    expect(r.body).toMatchObject({ code: 'forbidden' })
    // Refused before anything is read or any model is called.
    expect(fake.calls).toHaveLength(0)
    expect(fakeSql.calls.filter((c) => /question_assignments|approv/i.test(c.q))).toEqual([])
  })

  it('reports.view alone is not enough either: one of the writing permissions is required', async () => {
    permissions = ['reports.view']
    expect((await post('draft', body)).statusCode).toBe(403)
  })

  it.each(['reports.author', 'reports.create'])('reports.view + %s may draft', async (writing) => {
    const fake = fakeProvider(okResult({ text: 'Draft.' }))
    setLlmProviderFactoryForTests(() => fake.provider)
    permissions = ['reports.view', writing]
    const r = await post('draft', body)
    expect(r.statusCode, JSON.stringify(r.body)).toBe(200)
    expect(fake.calls).toHaveLength(1)
  })
})

describe('a stored draft belongs to the person who generated it', () => {
  it('findDraft filters on the organisation and the user', async () => {
    await findDraft(fakeSql as never, 'org-a', 'user-1', DRAFT_ID)
    const q = fakeSql.calls.at(-1)!
    expect(q.q).toContain('org_id = $?')
    expect(q.q).toContain('user_id = $?')
    expect(q.values).toEqual([DRAFT_ID, 'org-a', 'user-1'])
  })

  it('findDraft finds nothing for a caller without a user (an API key)', async () => {
    expect(await findDraft(fakeSql as never, 'org-a', null, DRAFT_ID)).toBeUndefined()
    expect(fakeSql.calls).toEqual([])
  })

  it('POST /api/ai/insert-draft answers 404 for a colleague’s draft and looks it up as the caller', async () => {
    // The database holds the draft for user-1; the caller is user-2 of the same organisation.
    fakeSql = makeFakeSql((q, values) => {
      if (q.includes('FROM ai_drafts'))
        return values.includes('user-1')
          ? [{ id: DRAFT_ID, action: 'draft', body: 'x', segments: [{ t: 'text', text: 'x' }], citations: [] }]
          : []
      return []
    })
    permissions = ['reports.view', 'reports.author']
    sub = 'user-2'
    const r = await post('insert-draft', { draftId: DRAFT_ID, sectionId: SECTION_ID, baseRevision: 0 })
    expect(r.statusCode).toBe(404)
    expect(r.body).toMatchObject({ code: 'ai_draft_not_found' })
    const lookup = fakeSql.calls.find((c) => c.q.includes('FROM ai_drafts'))!
    expect(lookup.values).toContain('user-2')
    // Nothing of the section was read or written.
    expect(fakeSql.calls.filter((c) => c.q.includes('report_sections'))).toEqual([])
  })
})
