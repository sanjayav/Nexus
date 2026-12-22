/**
 * /admin/gwp — static IPCC reference: the value set drives the table and the
 * headline figures; search filters (empty state clears); a gas opens with the
 * three published sets.
 */
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import GWPValues from '../../features/reference-data/GWPValues'
import { GWP_DATA, ar5ToAr6Change, gwpValue, logShare } from '../../features/reference-data/gwp/data'

function renderPage() {
  return render(
    <MemoryRouter>
      <GWPValues />
    </MemoryRouter>,
  )
}

describe('GWP reference data', () => {
  const methane = GWP_DATA.find((g) => g.id === 'gwp-002')!

  it('reads the value of the chosen set', () => {
    expect(gwpValue(methane, 'ar6_100')).toBe(29.8)
    expect(gwpValue(methane, 'ar5_100')).toBe(30)
    expect(gwpValue(methane, 'ar6_20')).toBe(82.5)
  })

  it('computes the AR5 → AR6 change and the log position', () => {
    expect(ar5ToAr6Change(methane)).toBeCloseTo(-0.667, 2)
    expect(ar5ToAr6Change(GWP_DATA.find((g) => g.id === 'gwp-024')!)).toBeNull()
    expect(logShare(0, 25200)).toBe(0)
    expect(logShare(25200, 25200)).toBe(100)
  })
})

describe('<GWPValues />', () => {
  it('leads with the value set and shows every gas', () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'GWP values' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'GWP-100 · AR6' })).toHaveAttribute('aria-checked', 'true')
    const table = screen.getByRole('table', { name: 'GWP reference table' })
    expect(within(table).getAllByRole('row')).toHaveLength(GWP_DATA.length + 1)
    expect(within(table).getByText('29.8')).toBeInTheDocument()
  })

  it('switches the table to another value set', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('radio', { name: 'GWP-20 · AR6' }))
    const table = screen.getByRole('table', { name: 'GWP reference table' })
    expect(within(table).getByText('82.5')).toBeInTheDocument()
    expect(within(table).getByRole('columnheader', { name: 'GWP-20 · AR6' })).toBeInTheDocument()
  })

  it('filters by search and clears from the empty state', async () => {
    const user = userEvent.setup()
    renderPage()
    const search = screen.getByRole('searchbox', { name: /Search by name/ })
    await user.type(search, 'SF₆')
    expect(screen.getByText('Sulphur hexafluoride', { selector: 'button' })).toBeInTheDocument()
    await user.clear(search)
    await user.type(search, 'no such gas')
    expect(screen.getByText('No gases match your search.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /clear filters/i }))
    expect(screen.getByRole('table', { name: 'GWP reference table' })).toBeInTheDocument()
  })

  it('opens a gas with its three published value sets', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: /Nitrous oxide/ }))
    const sheet = await screen.findByRole('dialog')
    expect(within(sheet).getByText('Published value sets')).toBeInTheDocument()
    expect(within(sheet).getByText('10024-97-2')).toBeInTheDocument()
    expect(within(sheet).getAllByText('273').length).toBeGreaterThan(1)
  })
})
