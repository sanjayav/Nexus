/**
 * Table density: compact (36 px rows) by default, a stored choice wins, and
 * nothing is written to storage until the user chooses.
 */
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DEFAULT_DENSITY, DensityProvider, useDensity } from '../../lib/density'

function Probe() {
  const { density, setDensity } = useDensity()
  return (
    <>
      <span data-testid="density">{density}</span>
      <button type="button" onClick={() => setDensity('comfortable')}>
        comfortable
      </button>
      <button type="button" onClick={() => setDensity('compact')}>
        compact
      </button>
    </>
  )
}

const KEY = 'aeiforo_density'

beforeEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute('data-density')
})

describe('DensityProvider', () => {
  it('defaults to compact and does not store the default', () => {
    render(
      <DensityProvider>
        <Probe />
      </DensityProvider>,
    )
    expect(DEFAULT_DENSITY).toBe('compact')
    expect(screen.getByTestId('density')).toHaveTextContent('compact')
    expect(document.documentElement).toHaveAttribute('data-density', 'compact')
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('honours a stored preference', () => {
    localStorage.setItem(KEY, 'comfortable')
    render(
      <DensityProvider>
        <Probe />
      </DensityProvider>,
    )
    expect(screen.getByTestId('density')).toHaveTextContent('comfortable')
    expect(document.documentElement).toHaveAttribute('data-density', 'comfortable')
  })

  it('ignores an unknown stored value', () => {
    localStorage.setItem(KEY, 'huge')
    render(
      <DensityProvider>
        <Probe />
      </DensityProvider>,
    )
    expect(screen.getByTestId('density')).toHaveTextContent('compact')
  })

  it('stores the choice when the user changes it', async () => {
    render(
      <DensityProvider>
        <Probe />
      </DensityProvider>,
    )
    await act(() => userEvent.click(screen.getByRole('button', { name: 'comfortable' })))
    expect(localStorage.getItem(KEY)).toBe('comfortable')
    expect(document.documentElement).toHaveAttribute('data-density', 'comfortable')
    await act(() => userEvent.click(screen.getByRole('button', { name: 'compact' })))
    expect(localStorage.getItem(KEY)).toBe('compact')
    expect(document.documentElement).toHaveAttribute('data-density', 'compact')
  })
})
