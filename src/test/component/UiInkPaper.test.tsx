/**
 * Kit behaviour introduced by the "Ink & Paper" system: figures render at
 * their final value, deltas are ink with an arrow (never red/green), statuses
 * default to a dot, page headers carry a quiet meta row, and AI content and
 * route tabs have their own primitives.
 */
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AiMark, AiMarkInline, DeltaChip, NumberTicker, PageHeader, StatLedger, StatusPill, TabNav } from '../../ui'

describe('<NumberTicker />', () => {
  it('renders the final formatted value at once, with decimals and unit set apart', () => {
    render(<NumberTicker value={1937.34} format="number" precision={1} />)
    const figure = screen.getByRole('text', { name: '1,937.3' })
    expect(figure).toHaveTextContent('1,937.3')
    expect(figure.querySelector('.figure-decimal')).toHaveTextContent('.3')
  })

  it('keeps a whole number whole and still accepts the retired rollOnMount prop', () => {
    render(<NumberTicker value={17} rollOnMount={false} />)
    const figure = screen.getByRole('text', { name: '17' })
    expect(figure).toHaveTextContent('17')
    expect(figure.querySelector('.figure-decimal')).toBeNull()
  })

  it('treats a percent sign as the unit', () => {
    render(<NumberTicker value={14} format="percent" />)
    const figure = screen.getByRole('text')
    expect(figure.querySelector('.figure-decimal')).toHaveTextContent('%')
  })
})

describe('<DeltaChip />', () => {
  it('shows direction with a sign and arrow, without a status tone', () => {
    const { container, rerender } = render(<DeltaChip delta={{ value: 12, percent: true, goodWhen: 'down' }} />)
    const up = container.querySelector('[data-delta]')
    expect(up).toHaveAttribute('data-delta', 'up')
    expect(up).not.toHaveAttribute('data-tone')
    expect(up?.textContent).toMatch(/\+/)
    expect(up?.className).not.toMatch(/status-(success|danger)/)

    rerender(<DeltaChip delta={{ value: -3.2, percent: true }} />)
    expect(container.querySelector('[data-delta]')).toHaveAttribute('data-delta', 'down')
  })
})

describe('<StatLedger /> figures', () => {
  it('sets the unit beside the figure in the minor style and marks only figures that need attention', () => {
    const { container } = render(
      <MemoryRouter>
        <StatLedger
          items={[
            { id: 'scope1', label: 'Scope 1', value: 19373, unit: 'tCO₂e', tone: 'success' },
            { id: 'flags', label: 'Critical flags', value: 1, tone: 'danger' },
          ]}
        />
      </MemoryRouter>,
    )
    expect(container.querySelector('.figure-minor')).toHaveTextContent('tCO₂e')
    expect(container.querySelectorAll('[style*="--status-danger"]')).toHaveLength(1)
    expect(container.querySelectorAll('[style*="--status-success"]')).toHaveLength(0)
  })
})

describe('<StatusPill /> variants', () => {
  it('is a tone dot with plain text by default and a filled pill on request', () => {
    const { container, rerender } = render(<StatusPill status="approved" />)
    const dot = container.querySelector('.nx-pill')
    expect(dot).toHaveTextContent('Approved')
    expect(dot).toHaveAttribute('data-variant', 'dot')
    expect(dot).toHaveAttribute('data-tone', 'success')
    expect(container.querySelectorAll('.nx-pill-dot')).toHaveLength(1)

    rerender(<StatusPill status="approved" variant="pill" />)
    expect(container.querySelector('.nx-pill')).toHaveAttribute('data-variant', 'pill')
    expect(container.querySelectorAll('.nx-pill-dot')).toHaveLength(0)
  })
})

describe('<PageHeader />', () => {
  it('renders the title as the page heading with a plain eyebrow and a meta row', () => {
    const { container } = render(
      <MemoryRouter>
        <PageHeader
          eyebrow="Tuesday 22 December"
          title="Review queue"
          metaRow={['FY2026', 'GRI', null, 'Updated 2 hours ago']}
          variant="hero"
        />
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Review queue' })).toBeInTheDocument()
    expect(screen.getByText('Tuesday 22 December').className).not.toMatch(/kicker|uppercase/)
    const facts = container.querySelectorAll('[data-page-meta] > li')
    expect(facts).toHaveLength(3)
    expect(facts[2]).toHaveTextContent('Updated 2 hours ago')
    expect(container.querySelector('.backdrop-mesh')).toBeNull()
  })
})

describe('<AiMark />', () => {
  it('marks a block as AI content with its label and aside', () => {
    render(
      <AiMark label="AI-generated" aside={<span>3 sources</span>} as="section" aria-label="AI summary">
        <p>Scope 1 fell 3.2%.</p>
      </AiMark>,
    )
    const block = screen.getByRole('region', { name: 'AI summary' })
    expect(block).toHaveClass('ai-mark')
    expect(block).toHaveAttribute('data-ai-mark')
    expect(block).toHaveTextContent('AI-generated')
    expect(block).toHaveTextContent('3 sources')
    expect(block).toHaveTextContent('Scope 1 fell 3.2%.')
  })

  it('marks a span inside running text', () => {
    render(
      <p>
        Emissions <AiMarkInline>fell by a third</AiMarkInline> in 2026.
      </p>,
    )
    expect(screen.getByText('fell by a third')).toHaveAttribute('data-ai-mark', 'inline')
  })
})

describe('<TabNav />', () => {
  it('renders route tabs as links and marks the current one', () => {
    render(
      <MemoryRouter initialEntries={['/reports/library']}>
        <TabNav
          aria-label="Report"
          items={[
            { to: '/reports', label: 'Reports', end: true },
            { to: '/reports/library', label: 'Disclosure index', count: 4 },
          ]}
        />
      </MemoryRouter>,
    )
    const nav = screen.getByRole('navigation', { name: 'Report' })
    expect(nav).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Disclosure index/ })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Reports' })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'Reports' })).toHaveAttribute('href', '/reports')
  })
})
