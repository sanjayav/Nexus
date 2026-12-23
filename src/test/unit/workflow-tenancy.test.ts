/**
 * Cross-tenant access to legacy evidence through /api/workflow, and the
 * retired data_value workflow (M8: one pipeline — its actions answer 410).
 * Assignment evidence and the live pipeline are covered against a real
 * Postgres in src/test/node/collection-workflow.integration.test.ts.
 *
 * Runs the real handler against a fake, in-memory `sql` (no database). The
 * fake behaves like Postgres would for the queries it recognises: it returns
 * the row for an id unless the query carries the tenancy predicate
 * (DATA_VALUE_OWNER_EXPR in server/tenancy/tenancy.ts)
 *   COALESCE((to_jsonb(dv) ->> 'org_id')::uuid, eu.org_id, ry.organisation_id) = <org>
 * in which case it applies it. So an unscoped query (the pre-fix code) leaks
 * the foreign row and these tests fail; the scoped query hides it.
 *
 * Fixture: org A and org B share one reporting year owned by org A — exactly
 * the production shape, because the client posts a single hard-coded
 * reporting_year_id for every tenant. That's why scoping on the reporting
 * year alone would still let org A read org B's evidence.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { validateHeaderValue } from 'node:http'

type Token = { sub: string; org: string; email: string }
const tokens: Record<'A' | 'B', Token> = {
  A: { sub: 'user-a', org: 'org-a', email: 'a@a.example' },
  B: { sub: 'user-b', org: 'org-b', email: 'b@b.example' },
}
let currentToken: Token = tokens.A

// The kernel authenticates through server/auth/principal; the caller is whoever `currentToken` names.
vi.mock('../../../server/auth/principal', async (orig) => {
  const { testPrincipal } = await import('./fake-principal')
  return {
    ...(await orig<object>()),
    authenticate: async () => ({
      ok: true as const,
      principal: testPrincipal({ sub: currentToken.sub, org: currentToken.org, email: currentToken.email }),
    }),
  }
})
// The role check is org-agnostic (and admins bypass it entirely), so model the
// worst case: the caller passes every role check. Tenancy must still hold.
vi.mock('../../../server/collection/workflow', () => ({
  canEnter: async () => true,
  canReview: async () => true,
  canApprove: async () => true,
  canPublish: async () => true,
  emitAuditEvent: async () => ({ previousHash: '0x0', newHash: '0xabc' }),
  getPlatformRole: async () => 'admin',
  getWorkflowRolesForItem: async () => [],
}))
vi.mock('../../../server/notify/notify', () => ({ notify: async () => {} }))

// ─── In-memory tenant fixture ─────────────────────────────────────────

interface Dv {
  id: string
  entered_by: string | null
  reporting_year_id: string
  status: string
  questionnaire_item_id: string
  org_id?: string | null
}
interface Ev {
  id: string
  data_value_id: string
  filename: string
  file_type: string
  file_bytes: Buffer
}

let users: Record<string, { org_id: string }>
let years: Record<string, { organisation_id: string }>
let dataValues: Record<string, Dv>
let evidence: Record<string, Ev>
let writes: string[]
const EV_A = '0000000a-0000-4000-8000-00000000000a'
const EV_B = '0000000b-0000-4000-8000-00000000000b'

function resetDb() {
  users = { 'user-a': { org_id: 'org-a' }, 'user-b': { org_id: 'org-b' } }
  years = { 'ry-shared': { organisation_id: 'org-a' }, 'ry-b': { organisation_id: 'org-b' } }
  dataValues = {
    'dv-a': {
      id: 'dv-a',
      entered_by: 'user-a',
      reporting_year_id: 'ry-shared',
      status: 'draft',
      questionnaire_item_id: 'qi-1',
    },
    'dv-b': {
      id: 'dv-b',
      entered_by: 'user-b',
      reporting_year_id: 'ry-shared',
      status: 'draft',
      questionnaire_item_id: 'qi-1',
    },
    'dv-a-sub': {
      id: 'dv-a-sub',
      entered_by: 'user-a',
      reporting_year_id: 'ry-shared',
      status: 'submitted',
      questionnaire_item_id: 'qi-1',
    },
    'dv-b-sub': {
      id: 'dv-b-sub',
      entered_by: 'user-b',
      reporting_year_id: 'ry-shared',
      status: 'submitted',
      questionnaire_item_id: 'qi-1',
    },
    'dv-a-rev': {
      id: 'dv-a-rev',
      entered_by: 'user-a',
      reporting_year_id: 'ry-shared',
      status: 'reviewed',
      questionnaire_item_id: 'qi-1',
    },
    'dv-b-rev': {
      id: 'dv-b-rev',
      entered_by: 'user-b',
      reporting_year_id: 'ry-shared',
      status: 'reviewed',
      questionnaire_item_id: 'qi-1',
    },
  }
  evidence = {
    [EV_A]: {
      id: EV_A,
      data_value_id: 'dv-a',
      filename: '电网电费单.pdf',
      file_type: 'application/pdf',
      file_bytes: Buffer.from('%PDF-org-a'),
    },
    [EV_B]: {
      id: EV_B,
      data_value_id: 'dv-b',
      filename: 'org-b-confidential.pdf',
      file_type: 'application/pdf',
      file_bytes: Buffer.from('%PDF-org-b'),
    },
  }
  writes = []
}

const ownerOrg = (dv: Dv) =>
  dv.org_id ??
  (dv.entered_by ? users[dv.entered_by]?.org_id : undefined) ??
  years[dv.reporting_year_id]?.organisation_id

/** Value bound right after the SQL fragment ending in `marker`, if any. */
function param(strings: TemplateStringsArray, values: unknown[], marker: string): unknown {
  for (let i = 0; i < values.length; i++) {
    if (strings[i].replace(/\s+/g, ' ').trimEnd().endsWith(marker)) return values[i]
  }
  return undefined
}

const TENANCY = "COALESCE((to_jsonb(dv) ->> 'org_id')::uuid, eu.org_id, ry.organisation_id) ="

function fakeSql(strings: TemplateStringsArray, ...values: unknown[]): Promise<unknown[]> {
  const text = strings.join('?').replace(/\s+/g, ' ').trim()
  const org = param(strings, values, TENANCY) as string | undefined
  const visible = (dv: Dv | undefined) => !!dv && (org === undefined || ownerOrg(dv) === org)

  if (/^\s*(UPDATE|INSERT|DELETE)/i.test(text)) {
    writes.push(text)
    if (text.startsWith('DELETE FROM evidence'))
      Reflect.deleteProperty(evidence, param(strings, values, 'WHERE id =') as string)
    if (text.includes('INSERT INTO evidence'))
      return Promise.resolve([
        { id: 'ev-new', filename: 'x', file_type: null, file_size: 1, file_hash: '0x', uploaded_at: '' },
      ])
    if (text.includes('INSERT INTO data_value')) {
      // enter-value / connector-pull: (questionnaire_item_id, reporting_year_id, …)
      const row: Dv = {
        id: `dv-new-${writes.length}`,
        entered_by: currentToken.sub,
        reporting_year_id: values[1] as string,
        status: 'draft',
        questionnaire_item_id: values[0] as string,
        org_id: null,
      }
      dataValues[row.id] = row
      return Promise.resolve([{ ...row }])
    }
    if (text.startsWith('UPDATE data_value SET org_id')) {
      const dv = dataValues[param(strings, values, 'WHERE id =') as string]
      if (dv && dv.org_id == null) dv.org_id = values[0] as string
    }
    return Promise.resolve([])
  }
  if (text.includes('FROM evidence')) {
    const byId = (param(strings, values, 'e.id =') ?? param(strings, values, 'FROM evidence WHERE id =')) as
      string | undefined
    const byDv = param(strings, values, 'e.data_value_id =') as string | undefined
    const rows = Object.values(evidence)
      .filter((e) => (byId ? e.id === byId : byDv ? e.data_value_id === byDv : false))
      .filter((e) => visible(dataValues[e.data_value_id]))
      .map((e) => ({
        ...e,
        status: dataValues[e.data_value_id].status,
        questionnaire_item_id: dataValues[e.data_value_id].questionnaire_item_id,
      }))
    return Promise.resolve(rows)
  }
  if (text.includes('FROM reporting_year')) {
    const id = param(strings, values, 'WHERE id =') as string
    const yOrg = param(strings, values, 'AND organisation_id =') as string | undefined
    const y = years[id]
    return Promise.resolve(y && (yOrg === undefined || y.organisation_id === yOrg) ? [{ id }] : [])
  }
  if (text.includes('COUNT(*)::int AS cnt')) return Promise.resolve([{ cnt: 0 }])
  if (text.includes('FROM org_members')) return Promise.resolve([]) // no member row → "sees all"
  if (text.includes('FROM data_value')) {
    const id = (param(strings, values, 'dv.id =') ?? param(strings, values, 'FROM data_value WHERE id =')) as
      string | undefined
    if (id) return Promise.resolve(visible(dataValues[id]) ? [dataValues[id]] : [])
    const status = /dv\.status = '(\w+)'/.exec(text)?.[1]
    if (status) return Promise.resolve(Object.values(dataValues).filter((dv) => dv.status === status && visible(dv)))
  }
  return Promise.resolve([])
}

vi.mock('../../../server/platform/db', () => ({ getDb: () => fakeSql }))

// ─── Request / response doubles ──────────────────────────────────────

function fakeRes() {
  const out = { statusCode: 0, body: undefined as unknown, headers: {} as Record<string, string> }
  const res = {
    // validateHeaderValue throws ERR_INVALID_CHAR exactly like Node's res.setHeader.
    setHeader(k: string, v: string) {
      validateHeaderValue(k, v)
      out.headers[k.toLowerCase()] = v
      return res
    },
    status(c: number) {
      out.statusCode = c
      return res
    },
    json(b: unknown) {
      out.body = b
      return res
    },
    send(b: unknown) {
      out.body = b
      return res
    },
    end(b?: unknown) {
      if (b !== undefined) out.body = b
      return res
    },
  }
  return { res, out }
}

async function call(
  as: 'A' | 'B',
  req: { method: 'GET' | 'POST'; query?: Record<string, string>; body?: Record<string, unknown> },
) {
  currentToken = tokens[as]
  const { default: handler } = await import('../../../api/workflow/index')
  const { res, out } = fakeRes()
  await handler({ headers: {}, query: {}, ...req } as never, res as never)
  return out
}

beforeEach(resetDb)

describe('GET view=evidence-file', () => {
  it('lets the owning org download its evidence, with a safe Chinese filename header', async () => {
    const out = await call('A', { method: 'GET', query: { view: 'evidence-file', evidence_id: EV_A } })
    expect(out.statusCode).toBe(200)
    expect(String(out.body)).toBe('%PDF-org-a')
    expect(out.headers['content-disposition']).toBe(
      `attachment; filename="download.pdf"; filename*=UTF-8''${encodeURIComponent('电网电费单.pdf')}`,
    )
  })

  it("returns 404 (not 403) for another org's evidence id", async () => {
    const out = await call('B', { method: 'GET', query: { view: 'evidence-file', evidence_id: EV_A } })
    expect(out.statusCode).toBe(404)
    expect(out.body).toMatchObject({ code: 'not_found' })
  })

  it('denies the reporting-year owner access to evidence another org entered in that shared year', async () => {
    const out = await call('A', { method: 'GET', query: { view: 'evidence-file', evidence_id: EV_B } })
    expect(out.statusCode).toBe(404)
  })
})

describe('retired data_value workflow (M8)', () => {
  it.each(['enter-value', 'submit', 'review', 'approve', 'publish'])('POST %s → 410 and no write', async (action) => {
    const out = await call('A', {
      method: 'POST',
      body: {
        action,
        data_value_id: 'dv-a',
        reporting_year_id: 'ry-shared',
        question_id: 'qi-1',
        value: 1,
        decision: 'approve',
      },
    })
    expect(out.statusCode).toBe(410)
    expect(out.body).toMatchObject({ code: 'workflow_retired' })
    expect(writes).toEqual([])
  })

  it.each(['review-queue', 'approval-queue'])('GET %s → 410', async (view) => {
    const out = await call('A', { method: 'GET', query: { view } })
    expect(out.statusCode).toBe(410)
  })

  it('the simulated connector-pull action is gone (unknown action, no write)', async () => {
    const out = await call('B', {
      method: 'POST',
      body: { action: 'connector-pull', question_id: 'qi-1', reporting_year_id: 'ry-b', connector: 'sap' },
    })
    expect(out.statusCode).toBe(400)
    expect(out.body).toMatchObject({ code: 'unknown_action' })
    expect(writes).toEqual([])
  })

  it('evidence can no longer be attached to a data value', async () => {
    const out = await call('A', {
      method: 'POST',
      body: {
        action: 'upload-evidence',
        data_value_id: 'dv-a',
        filename: 'x.pdf',
        content_base64: Buffer.from('x').toString('base64'),
      },
    })
    expect(out.statusCode).toBe(400)
    expect(writes).toEqual([])
  })

  it('remove-evidence on a legacy (data_value) or foreign file is a 404 and deletes nothing', async () => {
    const out = await call('B', { method: 'POST', body: { action: 'remove-evidence', evidence_id: EV_A } })
    expect(out.statusCode).toBe(404)
    expect(evidence[EV_A]).toBeDefined()
    expect(writes).toEqual([])
  })
})
