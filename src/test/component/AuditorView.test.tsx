/**
 * /reports/auditor — approved figures with coverage, the engagement, the
 * lineage sheet (hash recomputed in the browser), empty and error states.
 */
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { server } from '../server'
import { TestProviders } from '../providers'
import { setToken } from '../../lib/session'
import { computeApprovalHashBrowser } from '../../lib/approvalHash'
import type { ApprovedValue } from '../../lib/api/collection'
import AuditorView from '../../features/assurance/AuditorView'

const PERIOD = { id: 'p1', framework_id: 'gri', year: 2026, label: 'FY2026', status: 'active' }

async function approval(over: Partial<ApprovedValue> = {}): Promise<ApprovedValue> {
  const base: ApprovedValue = {
    approvalId: 'ap1',
    assignmentId: 'as1',
    questionId: 'qi-1',
    frameworkId: 'gri',
    griCode: 'E1-6',
    lineItem: 'Gross Scope 1 GHG emissions',
    lineItemZh: null,
    entityId: 'e1',
    periodId: 'p1',
    responseType: 'numeric',
    value: 1250,
    valueText: '1250',
    unit: 'tCO2e',
    narrativeBody: null,
    evidenceIds: [],
    approvedBy: 'u9',
    approvedByName: 'Wang Jing',
    approvedAt: '2026-12-01T09:00:00Z',
    contentHash: '',
    current: true,
    supersededAt: null,
    supersededReason: null,
    ...over,
  }
  return { ...base, contentHash: over.contentHash ?? (await computeApprovalHashBrowser(base)) }
}

function mockWorkspace({
  approved,
  engagements = [],
  approvedStatus = 200,
}: {
  approved: ApprovedValue[]
  engagements?: unknown[]
  approvedStatus?: number
}) {
  server.use(
    http.get('/api/org', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'periods') return HttpResponse.json([PERIOD])
      if (view === 'entities') return HttpResponse.json([{ id: 'e1', name: 'Zhaoqing Plant' }])
      if (view === 'assurance-requests') return HttpResponse.json(engagements)
      return undefined
    }),
    http.get('/api/workflow', ({ request }) => {
      const view = new URL(request.url).searchParams.get('view')
      if (view === 'approved-values')
        return approvedStatus === 200
          ? HttpResponse.json(approved)
          : HttpResponse.json({ error: 'down', code: 'server_error' }, { status: approvedStatus })
      if (view === 'assignment-history') {
        return HttpResponse.json({
          events: [
            {
              id: 'ev1',
              action: 'transition',
              kind: null,
              from: 'in_progress',
              to: 'submitted',
              comment: null,
              actor_name: 'Lin Xiaotong',
              actor_email: null,
              at: '2026-11-28T09:00:00Z',
            },
            {
              id: 'ev2',
              action: 'transition',
              kind: null,
              from: 'reviewed',
              to: 'approved',
              comment: 'Matches meter readings',
              actor_name: 'Wang Jing',
              actor_email: null,
              at: '2026-12-01T09:00:00Z',
            },
          ],
          reminders: [],
          approvals: [],
        })
      }
      return undefined
    }),
  )
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/reports/auditor']}>
      <TestProviders>
        <AuditorView />
      </TestProviders>
    </MemoryRouter>,
  )
}

beforeEach(() => setToken('fake-jwt'))

describe('<AuditorView />', () => {
  it('shows approved figures with coverage and the engagement', async () => {
    mockWorkspace({
      approved: [await approval()],
      engagements: [
        {
          id: 'ar1',
          period_id: 'p1',
          auditor_name: 'Chen Li',
          auditor_email: 'chen@lrqa.example',
          auditor_firm: 'Example Assurance LLP',
          opinion_type: 'limited',
          isae_reference: 'ISAE 3000 (Revised)',
          signed_by: 'Chen Li',
          signed_at: '2026-12-10T09:00:00Z',
          status: 'signed',
          requested_at: '2026-12-01T09:00:00Z',
          has_upload_link: false,
          statement_sha256: 'ab'.repeat(32),
          notes: null,
        },
      ],
    })
    renderPage()
    expect(await screen.findByRole('row', { name: 'Open lineage for E1-6' })).toBeInTheDocument()
    expect(screen.getByText('1 of 2 disclosures')).toBeInTheDocument()
    expect(screen.getByText('Example Assurance LLP')).toBeInTheDocument()
    expect(screen.getAllByText('Signed').length).toBeGreaterThan(0)
    // Only approved figures by default; "All disclosures" shows the rest.
    expect(screen.queryByText('Gross Scope 2 GHG emissions (location-based)')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: 'All disclosures' }))
    expect(await screen.findByText('Gross Scope 2 GHG emissions (location-based)')).toBeInTheDocument()
  })

  it('opens the lineage and verifies the content hash in the browser', async () => {
    mockWorkspace({ approved: [await approval()] })
    renderPage()
    await userEvent.click(await screen.findByRole('row', { name: 'Open lineage for E1-6' }))
    const sheet = await screen.findByRole('dialog')
    expect(await within(sheet).findByText('Content hash verified')).toBeInTheDocument()
    expect(within(sheet).getByText('Zhaoqing Plant')).toBeInTheDocument()
    expect(within(sheet).getByText('Matches meter readings')).toBeInTheDocument()
  })

  it('flags an approval whose stored hash does not match', async () => {
    mockWorkspace({ approved: [await approval({ contentHash: 'sha256:' + '0'.repeat(64) })] })
    renderPage()
    await userEvent.click(await screen.findByRole('row', { name: 'Open lineage for E1-6' }))
    const sheet = await screen.findByRole('dialog')
    expect((await within(sheet).findAllByText('Hash mismatch')).length).toBeGreaterThan(0)
  })

  it('explains when nothing is approved yet and no assurance was requested', async () => {
    mockWorkspace({ approved: [] })
    renderPage()
    expect(await screen.findByText('Nothing approved yet')).toBeInTheDocument()
    expect(screen.getByText('No assurance requested yet')).toBeInTheDocument()
    expect(screen.getByText('Not requested')).toBeInTheDocument()
  })

  it('shows an error when the approvals fail to load', async () => {
    mockWorkspace({ approved: [], approvedStatus: 500 })
    renderPage()
    expect(await screen.findByText("The auditor view didn't load")).toBeInTheDocument()
  })
})
