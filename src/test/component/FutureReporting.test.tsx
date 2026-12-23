/**
 * Future Reporting (src/features/future): the guided setup, "Report for me",
 * the run advancing on its clock, pause / next / jump / replay, the finished
 * state with its ways into the product, reduced motion, and zh. The module is
 * a mock: it must never send anything but GET.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../i18n'
import { server } from '../server'
import { TestProviders } from '../providers'
import { endSession, setToken } from '../../lib/session'
import { RouteTableProvider } from '../../lib/RouteTableProvider'
import { SERVED_PATHS } from '../../app/routes'
import { SYSTEM_ROLES, type SystemRoleSlug } from '../../../shared/access'
import { STAGE_BEATS, STAGE_KEYS } from '../../features/future/run'
import { FINGERPRINT, runTotals } from '../../features/future/mock'
import FutureReporting from '../../features/future/FutureReporting'

const motionPreference = vi.hoisted(() => ({ reduced: false }))
vi.mock('framer-motion', async (importOriginal) => ({
  ...(await importOriginal<typeof import('framer-motion')>()),
  useReducedMotion: () => motionPreference.reduced,
}))

let methods: string[] = []

function renderPage(slug: SystemRoleSlug = 'platform_admin') {
  const user = {
    id: 'u1',
    email: `${slug}@example.com`,
    name: 'Jane Mitchell',
    role: 'SO',
    tenantId: 'o1',
    orgId: 'o1',
    roles: [slug],
    primaryRole: slug,
    permissions: [...SYSTEM_ROLES[slug].permissions],
  }
  setToken('test-token')
  localStorage.setItem('aeiforo_auth_user', JSON.stringify(user))
  return render(
    <MemoryRouter initialEntries={['/future']}>
      <TestProviders>
        <RouteTableProvider paths={SERVED_PATHS}>
          <FutureReporting />
        </RouteTableProvider>
      </TestProviders>
    </MemoryRouter>,
  )
}

const stageOnScreen = () => screen.getByTestId('future-run').getAttribute('data-stage')
const beatOnScreen = () => Number(screen.getByTestId('future-run').getAttribute('data-beat'))
const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })
/** Let the clock run through these beats, one at a time (each beat arms the next timeout after it renders). */
const play = (beats: readonly number[]) => beats.forEach((ms) => advance(ms))
const WHOLE_RUN = STAGE_KEYS.flatMap((k) => STAGE_BEATS[k])
const start = () => fireEvent.click(screen.getByRole('button', { name: 'Report for me' }))

beforeEach(async () => {
  await i18n.changeLanguage('en')
  motionPreference.reduced = false
  methods = []
  server.use(
    http.all('*/api/*', ({ request }) => {
      methods.push(request.method)
      return HttpResponse.json({ error: 'unavailable' }, { status: 503 })
    }),
  )
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(new Date('2026-12-23T09:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
  endSession('signed_out')
  expect(methods.filter((m) => m !== 'GET')).toEqual([])
})

describe('<FutureReporting /> setup', () => {
  it('shows the headline, the beta notice and a prefilled guided setup', () => {
    renderPage()
    expect(
      screen.getByRole('heading', { level: 1, name: 'Your sustainability report, prepared for you.' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Beta')).toBeInTheDocument()
    expect(screen.getByTestId('future-note')).toHaveTextContent('Beta · illustrative preview, sample data')
    expect(screen.getByTestId('future-note')).toHaveTextContent('Nothing is read from or saved to your organisation.')
    expect(screen.getByRole('radio', { name: '2026' })).toBeChecked()
    const pressed = (name: RegExp) => screen.getByRole('button', { name }).getAttribute('aria-pressed')
    expect([pressed(/HKEX ESG Code/), pressed(/SSE \/ SZSE/), pressed(/^GRI/), pressed(/^ISSB/)]).toEqual([
      'true',
      'true',
      'true',
      'false',
    ])
    expect(screen.getByRole('radio', { name: 'Bilingual' })).toBeChecked()
    expect(screen.getByLabelText('What matters most this year?')).toHaveValue('')
    expect(screen.getByTestId('future-reporting')).toHaveAttribute('data-run', 'idle')
  })

  it('asks for a framework before it starts', () => {
    renderPage()
    for (const name of [/HKEX ESG Code/, /SSE \/ SZSE/, /^GRI/]) fireEvent.click(screen.getByRole('button', { name }))
    start()
    expect(screen.getByRole('alert')).toHaveTextContent('Choose at least one framework.')
    expect(screen.queryByTestId('future-run')).toBeNull()
  })
})

describe('<FutureReporting /> run', () => {
  it('"Report for me" starts the run on Plan with the sample company and the chosen setup', () => {
    renderPage()
    fireEvent.click(screen.getByRole('radio', { name: '2025' }))
    fireEvent.click(screen.getByRole('button', { name: /^ISSB/ }))
    fireEvent.change(screen.getByLabelText('What matters most this year?'), {
      target: { value: 'Water at the East base' },
    })
    start()
    expect(screen.getByTestId('future-reporting')).toHaveAttribute('data-run', 'running')
    expect(stageOnScreen()).toBe('plan')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Aeiforo Group · 2025 Sustainability Report')
    expect(screen.getByTestId('future-note')).toHaveTextContent('Beta · illustrative preview, sample data')
    expect(screen.getByTestId('future-announcer')).toHaveTextContent('Stage 1 of 6: Plan.')
    expect(screen.getByTestId('future-caption')).toHaveTextContent('Reading the frameworks you chose')
    expect(screen.getByTestId('future-priority')).toHaveTextContent('Water at the East base')
    expect(within(screen.getByTestId('future-canvas')).getByText('ISSB')).toBeInTheDocument()
  })

  it('advances beat by beat on its clock and moves on to Collect', () => {
    renderPage()
    start()
    expect(beatOnScreen()).toBe(0)
    advance(STAGE_BEATS.plan[0])
    expect(beatOnScreen()).toBe(1)
    expect(screen.getByTestId('future-caption')).toHaveTextContent('Mapping required disclosures to data points')
    play(STAGE_BEATS.plan.slice(1))
    expect(stageOnScreen()).toBe('collect')
    expect(screen.getByTestId('future-announcer')).toHaveTextContent('Stage 2 of 6: Collect.')
    expect(screen.getByRole('button', { name: 'Go to Plan (Done)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Go to Collect (In progress)' })).toHaveAttribute('aria-current', 'step')
  })

  it('pauses, steps with Next, and plays again', () => {
    renderPage()
    start()
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    advance(60_000)
    expect([stageOnScreen(), beatOnScreen()]).toEqual(['plan', 0])
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect([stageOnScreen(), beatOnScreen()]).toEqual(['plan', STAGE_BEATS.plan.length - 1])
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect([stageOnScreen(), beatOnScreen()]).toEqual(['collect', STAGE_BEATS.collect.length - 1])
    expect(screen.getByTestId('future-anomaly-status')).toHaveTextContent('Confirmed by He Jing')
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    advance(STAGE_BEATS.collect[STAGE_BEATS.collect.length - 1])
    expect(stageOnScreen()).toBe('review')
  })

  it('skips a stage, changes speed, jumps from the rail, replays and returns to the setup', () => {
    renderPage()
    start()
    fireEvent.click(screen.getByRole('button', { name: 'Skip stage' }))
    expect([stageOnScreen(), beatOnScreen()]).toEqual(['collect', 0])
    fireEvent.click(screen.getByRole('button', { name: /Playback speed 1×/ }))
    advance(STAGE_BEATS.collect[0] / 2)
    expect(beatOnScreen()).toBe(1)
    fireEvent.click(screen.getByRole('button', { name: /Go to Sign/ }))
    expect([stageOnScreen(), beatOnScreen()]).toEqual(['sign', 0])
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect([stageOnScreen(), beatOnScreen()]).toEqual(['write', STAGE_BEATS.write.length - 1])
    fireEvent.click(screen.getByRole('button', { name: 'Replay' }))
    expect([stageOnScreen(), beatOnScreen()]).toEqual(['plan', 0])
    fireEvent.click(screen.getByRole('button', { name: 'Change setup' }))
    expect(screen.queryByTestId('future-run')).toBeNull()
    expect(screen.getByRole('button', { name: 'Report for me' })).toBeInTheDocument()
  })

  it('plays through to the published report and offers the ways into the product', () => {
    renderPage()
    start()
    play(WHOLE_RUN)
    expect(screen.getByTestId('future-reporting')).toHaveAttribute('data-run', 'done')
    expect(screen.getByTestId('future-announcer')).toHaveTextContent('The run is complete. The report is published.')
    const totals = runTotals(['hkex', 'sse', 'gri'])
    const summary = within(screen.getByTestId('future-summary'))
    expect(summary.getAllByText(String(totals.disclosures)).length).toBeGreaterThan(0)
    expect(summary.getByText('Illustrative estimate')).toBeInTheDocument()
    const done = within(screen.getByTestId('future-done'))
    expect(done.getByRole('link', { name: 'Start in Plan' })).toHaveAttribute('href', '/setup')
    expect(done.getByRole('link', { name: 'Open Collect' })).toHaveAttribute('href', '/my-tasks')
    expect(done.getByRole('link', { name: 'Open Reports' })).toHaveAttribute('href', '/reports')
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Replay' })).toBeInTheDocument()
    for (const name of STAGE_KEYS.map((k) => k[0].toUpperCase() + k.slice(1)))
      expect(screen.getByRole('button', { name: `Go to ${name} (Done)` })).toBeInTheDocument()
  })

  it('only links to pages the role may open', () => {
    renderPage('auditor')
    start()
    play(WHOLE_RUN)
    const done = within(screen.getByTestId('future-done'))
    expect(done.queryByRole('link', { name: 'Start in Plan' })).toBeNull()
    // The same rule as the shell's cycle spine: the first Collect page the role's permissions open.
    expect(done.getByRole('link', { name: 'Open Collect' })).toHaveAttribute('href', '/data/spreadsheet')
    expect(done.getByRole('link', { name: 'Open Reports' })).toHaveAttribute('href', '/reports')
  })
})

describe('<FutureReporting /> publish', () => {
  const view = () => screen.getByTestId('future-preview').querySelector('article')
  const steps = () =>
    [...screen.getByTestId('future-delivery').querySelectorAll(':scope > li')].map((li) =>
      li.getAttribute('data-state'),
    )
  const pages = () => screen.getByRole('radiogroup', { name: 'Report pages' })

  it('typesets the report page by page, then exports, packs and publishes it', () => {
    renderPage()
    start()
    fireEvent.click(screen.getByRole('button', { name: /Go to Publish/ }))
    expect([stageOnScreen(), beatOnScreen()]).toEqual(['publish', 0])
    expect(view()).toHaveAttribute('data-view', 'cover')
    expect(view()).toHaveAttribute('data-assemble', 'true')
    expect(steps()).toEqual(['active', 'pending', 'pending', 'pending'])

    const typeset = ['letter', 'glance', 'climate', 'index']
    typeset.forEach((name, i) => {
      advance(STAGE_BEATS.publish[i])
      expect(view()).toHaveAttribute('data-view', name)
      expect(screen.getByTestId('future-caption')).toHaveTextContent(
        ["Setting the Board's message", "Laying out the year's figures", 'Drawing the chart', 'Building the framework'][
          i
        ],
      )
    })

    advance(STAGE_BEATS.publish[4])
    // The pages are set: the finished report shows its cover again while it is delivered.
    expect(view()).toHaveAttribute('data-view', 'cover')
    expect(view()).toHaveAttribute('data-assemble', 'false')
    expect(steps()).toEqual(['done', 'active', 'pending', 'pending'])
    const delivery = within(screen.getByTestId('future-delivery'))
    expect(delivery.getByText('Aeiforo-ESG-2026.pdf')).toBeInTheDocument()
    expect(delivery.getByText('Aeiforo-ESG-2026-XBRL.zip')).toBeInTheDocument()
    advance(STAGE_BEATS.publish[5])
    expect(steps()).toEqual(['done', 'done', 'active', 'pending'])
    advance(STAGE_BEATS.publish[6])
    expect(steps()).toEqual(['done', 'done', 'done', 'active'])
    expect(screen.getByTestId('future-delivery')).toHaveTextContent('aeiforo-group.example/esg-2026')
    expect(delivery.getByText('Matches the signed fingerprint')).toBeInTheDocument()
    expect(delivery.getByText(`${FINGERPRINT.slice(0, 8)}…${FINGERPRINT.slice(-4)}`)).toBeInTheDocument()
    advance(STAGE_BEATS.publish[7])
    expect(steps()).toEqual(['done', 'done', 'done', 'done'])
    expect(screen.getByTestId('future-caption')).toHaveTextContent('Published')
    expect(screen.queryByTestId('future-done')).toBeNull()
    advance(STAGE_BEATS.publish[8])
    expect(screen.getByTestId('future-done')).toBeInTheDocument()
  })

  it('sums up what the agent did and what people decided, with the estimate labelled', () => {
    renderPage()
    start()
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    fireEvent.click(screen.getByRole('button', { name: /Go to Publish/ }))
    const totals = runTotals(['hkex', 'sse', 'gri'])
    const summary = screen.getByTestId('future-summary')
    const figure = (label: string) => within(summary).getByText(label).closest('div')
    const agent = within(summary).getByRole('heading', { name: 'Done by the agent' }).parentElement
    expect(agent).toHaveTextContent('Disclosures covered')
    expect(agent).toHaveTextContent('Values collected')
    expect(agent).toHaveTextContent('Evidence files linked')
    expect(figure('Disclosures covered')).toHaveTextContent(String(totals.disclosures))
    const people = within(summary).getByRole('heading', { name: 'Decided by your people' }).parentElement
    expect(people).toHaveTextContent('Flagged values resolved')
    expect(figure('Flagged values resolved')).toHaveTextContent(String(totals.flagged))
    expect(figure('Sign-offs')).toHaveTextContent('4')
    const estimate = within(summary).getByRole('heading', { name: 'Illustrative estimate' }).parentElement
    expect(estimate).toHaveTextContent(`${totals.daysSaved}`)
    expect(estimate).toHaveTextContent('Working days saved')
  })

  it('lets the visitor read the pages and both editions of a bilingual report', () => {
    renderPage()
    start()
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    fireEvent.click(screen.getByRole('button', { name: /Go to Publish/ }))
    // Stepping: the finished composition, nothing left to assemble.
    expect(view()).toHaveAttribute('data-view', 'cover')
    expect(view()).toHaveAttribute('data-assemble', 'false')
    expect(view()).toHaveAttribute('lang', 'en')
    expect(view()).toHaveTextContent('Aeiforo Group')
    expect(view()).toHaveTextContent('Sustainability Report')
    expect(view()).toHaveTextContent(
      'Prepared in line with the HKEX ESG Code, the SSE / SZSE guidelines and the GRI Standards',
    )

    fireEvent.click(within(pages()).getByRole('radio', { name: 'Message' }))
    expect(view()).toHaveAttribute('data-view', 'letter')
    expect(view()).toHaveTextContent('we brought our operational emissions down by 5.5% while output grew')
    expect(screen.getByRole('group', { name: 'Report preview: Message' })).toBeInTheDocument()
    // The page switch is a radio group: arrow keys turn the page.
    fireEvent.keyDown(within(pages()).getByRole('radio', { name: 'Message' }), { key: 'ArrowRight' })
    expect(view()).toHaveAttribute('data-view', 'glance')
    expect(view()).toHaveTextContent('260,850')
    expect(view()).toHaveTextContent('2.8% vs 2025')
    fireEvent.click(within(pages()).getByRole('radio', { name: 'Index' }))
    expect(within(screen.getByTestId('future-preview')).getAllByRole('row')).toHaveLength(7)
    expect(view()).toHaveTextContent('The full report indexes all 236 disclosures.')

    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Edition' })).getByRole('radio', { name: '中文' }))
    expect(view()).toHaveAttribute('lang', 'zh-CN')
    expect(view()).toHaveAttribute('data-view', 'index')
    expect(view()).toHaveTextContent('对标索引表')
    expect(view()).toHaveTextContent('完整报告已为全部 236 个披露项编制索引。')
    fireEvent.click(within(pages()).getByRole('radio', { name: 'Cover' }))
    expect(view()).toHaveTextContent('Aeiforo 集团')
    expect(view()).toHaveTextContent('依据港交所 ESG 守则、沪深交易所指引、GRI 标准编制')
  })

  it('follows the setup: the report language, the year and the frameworks, not the interface language', () => {
    renderPage()
    fireEvent.click(screen.getByRole('radio', { name: '2025' }))
    fireEvent.click(screen.getByRole('button', { name: /^ISSB/ }))
    fireEvent.click(screen.getByRole('radio', { name: 'Chinese' }))
    start()
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    fireEvent.click(screen.getByRole('button', { name: /Go to Publish/ }))
    expect(view()).toHaveAttribute('lang', 'zh-CN')
    expect(view()).toHaveTextContent('可持续发展报告')
    expect(view()).toHaveTextContent('2025')
    expect(view()).toHaveTextContent('IFRS S1、S2 编制')
    expect(screen.queryByRole('radiogroup', { name: 'Edition' })).toBeNull()
    // The interface stays in English around the Chinese report.
    expect(screen.getByRole('radiogroup', { name: 'Report pages' })).toBeInTheDocument()
    const delivery = screen.getByTestId('future-delivery')
    expect(delivery).toHaveTextContent('86 pages · Chinese')
    expect(delivery).toHaveTextContent('Aeiforo-ESG-2025.pdf')
    expect(delivery).toHaveTextContent('HKEX ESG Code · SSE / SZSE guidelines · GRI · ISSB')
    fireEvent.click(within(pages()).getByRole('radio', { name: 'Index' }))
    expect(within(screen.getByTestId('future-preview')).getAllByRole('row')).toHaveLength(9)
    expect(view()).toHaveTextContent('S2 ¶29')
  })

  it('keeps a page chosen by hand until the agent moves on', () => {
    renderPage()
    start()
    fireEvent.click(screen.getByRole('button', { name: /Go to Publish/ }))
    fireEvent.click(within(pages()).getByRole('radio', { name: 'Index' }))
    expect(view()).toHaveAttribute('data-view', 'index')
    expect(view()).toHaveAttribute('data-assemble', 'false')
    advance(STAGE_BEATS.publish[0])
    expect(view()).toHaveAttribute('data-view', 'letter')
    expect(view()).toHaveAttribute('data-assemble', 'true')
  })
})

describe('<FutureReporting /> reduced motion', () => {
  it('does not autoplay: each stage is shown finished and Next walks to the end', () => {
    motionPreference.reduced = true
    renderPage()
    start()
    expect([stageOnScreen(), beatOnScreen()]).toEqual(['plan', STAGE_BEATS.plan.length - 1])
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull()
    expect(screen.getByText(/Motion is reduced on this device/)).toBeInTheDocument()
    advance(120_000)
    expect([stageOnScreen(), beatOnScreen()]).toEqual(['plan', STAGE_BEATS.plan.length - 1])

    for (const expected of ['collect', 'review', 'write']) {
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))
      expect(stageOnScreen()).toBe(expected)
    }
    // The draft is complete at once, in the UI language, and switches language without streaming.
    const draft = screen.getByTestId('future-draft')
    expect(draft.querySelectorAll('[data-stream="done"]')).toHaveLength(2)
    expect(draft).toHaveTextContent('emissions totalled 260,850 tCO₂e, 5.5% lower than in 2025')
    expect(draft).toHaveTextContent('AI-generated')
    fireEvent.click(within(draft).getByRole('radio', { name: '中文' }))
    expect(draft).toHaveAttribute('data-doc-language', 'zh')
    expect(draft).toHaveTextContent('温室气体排放总量为 260,850 tCO₂e')

    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(stageOnScreen()).toBe('sign')
    expect(screen.getByTestId('future-fingerprint')).toHaveTextContent(FINGERPRINT)
    expect(screen.getByTestId('future-chain').querySelectorAll('[data-signed="true"]')).toHaveLength(4)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(stageOnScreen()).toBe('publish')
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }))
    expect(screen.getByTestId('future-done')).toBeInTheDocument()
  })
})

describe('<FutureReporting /> zh', () => {
  it('renders the setup and the run in Chinese', async () => {
    await i18n.changeLanguage('zh')
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: '报告交给 AI，决定权在您。' })).toBeInTheDocument()
    expect(screen.getByText('内测')).toBeInTheDocument()
    expect(screen.getByTestId('future-note')).toHaveTextContent('内测 · 演示预览，使用示例数据')
    fireEvent.click(screen.getByRole('button', { name: '一键生成报告' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Aeiforo 集团 · 2026 年可持续发展报告')
    expect(screen.getByTestId('future-announcer')).toHaveTextContent('第 1 步，共 6 步：规划。')
    fireEvent.click(screen.getByRole('button', { name: '暂停' }))
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole('button', { name: '下一步' }))
    expect(stageOnScreen()).toBe('write')
    const draft = screen.getByTestId('future-draft')
    expect(draft).toHaveAttribute('data-doc-language', 'zh')
    expect(draft).toHaveTextContent('人工智能生成')
    expect(draft).toHaveTextContent('应对气候变化与能源管理')
  })
})
