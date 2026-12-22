/**
 * /admin/audit-chain — verdict (intact / broken), ledger loading, empty and
 * error states, the block sheet with its chain links, and anchoring.
 */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import AuditChain from '../../features/assurance/AuditChain'
import { eventKind, filterLedger, toLedgerRow } from '../../features/assurance/model'

const USER = {
  id: 'u1',
  orgId: 'o1',
  email: 'admin@aeiforo.com',
  name: 'Test Admin',
  roles: ['platform_admin'],
  roleNames: ['Platform Admin'],
  permissions: ['audit.view', 'reports.publish', 'dashboard.view'],
}

const hash = (n: number) => `0x${String(n).repeat(64).slice(0, 64)}`
const record = (block: number, over: Record<string, unknown> = {}) => ({
  id: `r${block}`,
  record_type: 'activity_data',
  reference_id: null,
  data_hash: hash(block),
  previous_hash: block > 1 ? hash(block - 1) : null,
  block_number: block,
  transaction_hash: `0xtx${block}`,
  verifier_did: null,
  facility_name: 'Refinery Alpha',
  event_type: 'submitted',
  status: 'confirmed',
  metadata: { dataPoint: `point-${block}` },
  created_at: `2026-12-0${block}T10:00:00Z`,
  ...over,
})
const RECORDS = [
  record(1),
  record(2, { event_type: 'Approved', record_type: 'approval', facility_name: 'Plant Beta' }),
  record(3, { status: 'anchored', event_type: 'anchored' }),
]

function mockChain({
  records = () => HttpResponse.json(RECORDS),
  verify = () => HttpResponse.json({ verified: true, totalRecords: 3, brokenAt: null, tipHash: hash(3) }),
  anchors = () => HttpResponse.json([]),
}: { records?: () => Response; verify?: () => Response; anchors?: () => Response } = {}) {
  server.use(
    http.get('/api/auth/me', () => HttpResponse.json(USER)),
    http.get('/api/blockchain', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'verify') return verify()
      if (view === 'anchors') return anchors()
      return records()
    }),
  )
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/admin/audit-chain']}>
      <TestProviders>
        <AuditChain />
      </TestProviders>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  setToken('fake-jwt')
  localStorage.setItem('aeiforo_auth_user', JSON.stringify({ ...USER, role: 'PA', tenantId: 'o1' }))
})

describe('<AuditChain />', () => {
  it('leads with the verdict and lists the ledger newest first', async () => {
    mockChain()
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Chain intact' })).toBeInTheDocument()
    const rows = await screen.findAllByRole('row', { name: /Open block/ })
    expect(rows.map((r) => within(r).getAllByRole('cell')[0].textContent)).toEqual(['#3', '#2', '#1'])
    expect(screen.getByText('3 of 3 blocks')).toBeInTheDocument()
  })

  it('names the block where a broken chain fails and opens it', async () => {
    mockChain({
      verify: () =>
        HttpResponse.json({
          verified: false,
          totalRecords: 3,
          brokenAt: 2,
          brokenReason: 'data_hash mismatch',
          tipHash: hash(3),
        }),
    })
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Chain broken at block #2' })).toBeInTheDocument()
    expect(screen.getByText('Reason: data_hash mismatch')).toBeInTheDocument()
    await screen.findAllByRole('row', { name: /Open block/ })
    await userEvent.click(screen.getByRole('button', { name: 'Open block #2' }))
    const sheet = await screen.findByRole('dialog')
    expect(within(sheet).getByText('Block #2')).toBeInTheDocument()
  })

  it('opens a block with its hashes and verified links to its neighbours', async () => {
    mockChain()
    renderPage()
    await userEvent.click(await screen.findByRole('row', { name: 'Open block #2' }))
    const sheet = await screen.findByRole('dialog')
    expect(within(sheet).getByText(hash(2))).toBeInTheDocument()
    expect(within(sheet).getAllByText('Link matches')).toHaveLength(2)
  })

  it('filters the ledger by search', async () => {
    mockChain()
    renderPage()
    await screen.findAllByRole('row', { name: /Open block/ })
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search the ledger' }), 'point-1')
    await waitFor(() => expect(screen.getAllByRole('row', { name: /Open block/ })).toHaveLength(1))
    await userEvent.clear(screen.getByRole('searchbox', { name: 'Search the ledger' }))
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search the ledger' }), 'nothing-like-this')
    expect(await screen.findByText('No blocks match')).toBeInTheDocument()
  })

  it('shows an empty ledger', async () => {
    mockChain({
      records: () => HttpResponse.json([]),
      verify: () => HttpResponse.json({ verified: true, totalRecords: 0, brokenAt: null, tipHash: null }),
    })
    renderPage()
    expect(await screen.findByText('The ledger is empty')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Nothing to verify yet' })).toBeInTheDocument()
  })

  it('shows a load error with retry', async () => {
    let calls = 0
    mockChain({
      records: () => {
        calls += 1
        return calls === 1
          ? HttpResponse.json({ error: 'boom', code: 'server_error' }, { status: 500 })
          : HttpResponse.json(RECORDS)
      },
    })
    renderPage()
    expect(await screen.findByText("The ledger didn't load")).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /retry|try again/i }))
    expect(await screen.findByRole('row', { name: 'Open block #3' })).toBeInTheDocument()
  })

  it('anchors the chain tip and refreshes the anchors', async () => {
    let anchored = false
    mockChain({
      anchors: () =>
        HttpResponse.json(
          anchored
            ? [
                {
                  id: 'a1',
                  tip_hash: hash(3),
                  tip_block_number: 3,
                  anchor_method: 'ots',
                  calendar_url: null,
                  receipt_size: 412,
                  status: 'pending',
                  error_message: null,
                  anchored_at: '2026-12-22T10:00:00Z',
                  confirmed_at: null,
                  bitcoin_block_height: null,
                },
              ]
            : [],
        ),
    })
    server.use(
      http.post('/api/blockchain', () => {
        anchored = true
        return HttpResponse.json({
          ok: true,
          anchor_id: 'a1',
          tip_hash: hash(3),
          tip_block: 3,
          receipt_size: 412,
          anchored_at: '2026-12-22T10:00:00Z',
          status: 'pending',
        })
      }),
    )
    renderPage()
    expect(await screen.findByText('Not anchored yet', { selector: 'h3, h2, p, div' })).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: /Anchor to Bitcoin/ })[0])
    expect(await screen.findByText('Awaiting Bitcoin')).toBeInTheDocument()
  })
})

describe('ledger model', () => {
  it('normalises the event names the server writes', () => {
    expect(eventKind('Report Frozen')).toBe('reportFrozen')
    expect(eventKind('confirmed')).toBe('verified')
    expect(eventKind('restated')).toBe('corrected')
    expect(eventKind(null)).toBe('recorded')
  })

  it('searches hashes, block numbers and data points', () => {
    const rows = RECORDS.map((r) => toLedgerRow(r as never))
    expect(filterLedger(rows, { query: '0xtx2', kind: 'all', facility: '' }).map((r) => r.block)).toEqual([2])
    // A block's own hash also matches the next block, which stores it as its link.
    expect(filterLedger(rows, { query: hash(2).slice(0, 12), kind: 'all', facility: '' }).map((r) => r.block)).toEqual([
      2, 3,
    ])
    expect(filterLedger(rows, { query: '', kind: 'approved', facility: '' }).map((r) => r.block)).toEqual([2])
    expect(filterLedger(rows, { query: '', kind: 'all', facility: 'Plant Beta' })).toHaveLength(1)
  })
})
