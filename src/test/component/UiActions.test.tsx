/**
 * Promoted ui primitives — actions, selection, tables and overlays:
 * IconButton, Menu (portal), RowActions, Check, SearchField, MultiSelectFilter,
 * moveRowFocus, DetailList, Table (ref), StatLedger footnotes, Tooltip, Banner,
 * Tabs, SegmentedControl counts, BulkActionBar.
 */
import { createRef, useState } from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'
import {
  Banner,
  BulkAction,
  BulkActionBar,
  Check,
  DetailList,
  IconButton,
  Menu,
  MultiSelectFilter,
  RowActions,
  SearchField,
  SegmentedControl,
  StatLedger,
  Table,
  TableFrame,
  Tabs,
  Tooltip,
  moveRowFocus,
} from '../../ui'

describe('<IconButton />', () => {
  it('is a named button and forwards its ref', () => {
    const ref = createRef<HTMLButtonElement>()
    render(<IconButton ref={ref} label="Open row" icon={<svg />} reveal="dim" />)
    const btn = screen.getByRole('button', { name: 'Open row' })
    expect(btn).toBe(ref.current)
    expect(btn).toHaveAttribute('type', 'button')
    expect(btn.className).toContain('opacity-60')
  })
})

describe('<Menu portal />', () => {
  it('renders the panel in <body>, outside a clipping parent, and selects with the keyboard', async () => {
    const onSelect = vi.fn()
    const { container } = render(
      <div style={{ overflow: 'hidden' }} data-testid="clip">
        <Menu
          portal
          aria-label="Row actions"
          items={[{ id: 'a', label: 'Archive', onSelect }]}
          trigger={(p) => <button {...p}>More</button>}
        />
      </div>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'More' }))
    const menu = await screen.findByRole('menu', { name: 'Row actions' })
    expect(container.contains(menu)).toBe(false)
    expect(document.body.contains(menu)).toBe(true)
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    fireEvent.keyDown(menu, { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledOnce()
  })
})

describe('<RowActions />', () => {
  it('shows the edit action and an overflow menu', async () => {
    const onEdit = vi.fn()
    const onDelete = vi.fn()
    render(
      <RowActions
        menuLabel="More for INV-1"
        edit={{ label: 'Edit INV-1', onClick: onEdit }}
        items={[{ id: 'd', label: 'Delete', danger: true, onSelect: onDelete }]}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Edit INV-1' }))
    expect(onEdit).toHaveBeenCalledOnce()
    await userEvent.click(screen.getByRole('button', { name: 'More for INV-1' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    expect(onDelete).toHaveBeenCalledOnce()
  })
})

describe('<Check />', () => {
  it('reports the checked state and sets indeterminate on the DOM node', async () => {
    const onChange = vi.fn()
    const { rerender } = render(<Check checked={false} indeterminate label="Select all" onChange={onChange} />)
    const box = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Select all' })
    expect(box.indeterminate).toBe(true)
    await userEvent.click(box)
    expect(onChange).toHaveBeenCalledWith(true)
    rerender(<Check checked indeterminate label="Select all" onChange={onChange} />)
    expect(box.indeterminate).toBe(false)
  })
})

function SearchHarness({ shortcut = true }: { shortcut?: boolean }) {
  const [v, setV] = useState('')
  return <SearchField value={v} onChange={setV} placeholder="Search factors" shortcut={shortcut} />
}

describe('<SearchField />', () => {
  it('focuses on "/" from the page, clears with the button and with Esc', async () => {
    render(<SearchHarness />)
    const box = screen.getByRole('searchbox', { name: 'Search factors' })
    fireEvent.keyDown(document.body, { key: '/' })
    expect(box).toHaveFocus()
    await userEvent.type(box, 'diesel')
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(box).toHaveValue('')
    await userEvent.type(box, 'lpg{Escape}')
    expect(box).toHaveValue('')
  })

  it('leaves "/" alone when the shortcut is off', () => {
    render(<SearchHarness shortcut={false} />)
    fireEvent.keyDown(document.body, { key: '/' })
    expect(screen.getByRole('searchbox')).not.toHaveFocus()
    expect(screen.getByRole('searchbox')).not.toHaveAttribute('aria-keyshortcuts')
  })
})

function FilterHarness() {
  const [sel, setSel] = useState<string[]>([])
  return (
    <MultiSelectFilter
      label="Event"
      options={[
        { value: 'a', label: 'Approved' },
        { value: 'b', label: 'Rejected' },
      ]}
      selected={sel}
      onChange={setSel}
    />
  )
}

describe('<MultiSelectFilter />', () => {
  it('toggles options, shows the count and clears', async () => {
    render(<FilterHarness />)
    await userEvent.click(screen.getByRole('button', { name: /Event/ }))
    const group = screen.getByRole('group', { name: 'Event' })
    await userEvent.click(within(group).getByLabelText('Approved'))
    await userEvent.click(within(group).getByLabelText('Rejected'))
    expect(screen.getByRole('button', { name: /Event/ })).toHaveTextContent('2')
    await userEvent.click(within(group).getByRole('button', { name: 'Clear selection' }))
    expect(screen.getByRole('button', { name: /Event/ })).not.toHaveTextContent('2')
  })
})

describe('moveRowFocus', () => {
  it('moves focus between matching row buttons with ↑ ↓', () => {
    render(
      <div>
        {['a', 'b', 'c'].map((id) => (
          <button key={id} data-row onKeyDown={(e) => moveRowFocus(e, '[data-row]')}>
            {id}
          </button>
        ))}
      </div>,
    )
    const [a, b] = screen.getAllByRole('button')
    a.focus()
    fireEvent.keyDown(a, { key: 'ArrowDown' })
    expect(b).toHaveFocus()
    fireEvent.keyDown(b, { key: 'ArrowUp' })
    expect(a).toHaveFocus()
    fireEvent.keyDown(a, { key: 'ArrowUp' })
    expect(a).toHaveFocus()
  })
})

describe('<DetailList />', () => {
  it('renders a definition list with wide rows', () => {
    const { container } = render(
      <DetailList
        items={[
          { id: 'u', label: 'Unit', value: 'kWh' },
          { id: 'n', label: 'Notes', value: 'Long text', wide: true },
        ]}
      />,
    )
    expect(container.querySelectorAll('dt')).toHaveLength(2)
    expect(screen.getByText('Long text').parentElement).toHaveClass('col-span-2')
  })
})

describe('<Table />', () => {
  it('forwards a ref to the <table>', () => {
    const ref = createRef<HTMLTableElement>()
    render(
      <TableFrame>
        <Table ref={ref}>
          <tbody>
            <tr>
              <td>x</td>
            </tr>
          </tbody>
        </Table>
      </TableFrame>,
    )
    expect(ref.current?.tagName).toBe('TABLE')
    expect(ref.current).toHaveClass('data-table')
  })
})

describe('<StatLedger /> footnotes', () => {
  it('reserves the footnote line in every cell once any cell has one', () => {
    const { container } = render(
      <MemoryRouter>
        <StatLedger
          items={[
            { id: 'a', label: 'A', value: 1, hint: 'vs last year' },
            { id: 'b', label: 'B', value: 2 },
          ]}
        />
      </MemoryRouter>,
    )
    expect(container.querySelectorAll('[data-ledger-footnote]')).toHaveLength(2)
  })

  it('adds no footnote line when no cell has one', () => {
    const { container } = render(
      <MemoryRouter>
        <StatLedger items={[{ id: 'a', label: 'A', value: 1 }]} />
      </MemoryRouter>,
    )
    expect(container.querySelectorAll('[data-ledger-footnote]')).toHaveLength(0)
  })
})

function Plain() {
  return <span>plain label</span>
}

describe('<Tooltip /> with a trigger that cannot take a ref', () => {
  it('wraps it and still opens on focus', async () => {
    render(
      <Tooltip content="More about this">
        <Plain />
      </Tooltip>,
    )
    const wrapper = screen.getByText('plain label').parentElement!
    act(() => {
      fireEvent.focus(wrapper)
    })
    expect(await screen.findByRole('tooltip')).toHaveTextContent('More about this')
  })
})

describe('<Banner /> live regions', () => {
  it('is not a live region by default for calm tones', () => {
    render(<Banner tone="info">Heads up</Banner>)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
  it('announces when asked, and keeps alert for warnings', () => {
    render(
      <>
        <Banner tone="info" live>
          Saved
        </Banner>
        <Banner tone="warning">Read-only</Banner>
      </>,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Saved')
    expect(screen.getByRole('alert')).toHaveTextContent('Read-only')
  })
})

describe('<Tabs /> options', () => {
  it('stretches full width and wires icons and aria-controls', () => {
    render(
      <Tabs
        fullWidth
        size="md"
        aria-label="Method"
        tabs={[
          { id: 'e', label: 'Email', icon: <svg />, controls: 'panel-e' },
          { id: 'p', label: 'Phone' },
        ]}
      />,
    )
    expect(screen.getByRole('tablist', { name: 'Method' })).toHaveClass('w-full')
    const tab = screen.getByRole('tab', { name: 'Email' })
    expect(tab).toHaveAttribute('aria-controls', 'panel-e')
    expect(tab.className).toContain('flex-1')
  })
})

describe('<SegmentedControl /> counts', () => {
  it('shows a count after the label', () => {
    render(
      <SegmentedControl options={[{ value: 'a', label: 'Certificates', count: 12 }]} value="a" onChange={() => {}} />,
    )
    expect(screen.getByRole('radio', { name: /Certificates\s*12/ })).toBeInTheDocument()
  })
})

describe('<BulkActionBar />', () => {
  it('shows while rows are selected, runs actions and clears on Esc', async () => {
    const onClear = vi.fn()
    const onRemove = vi.fn()
    const { rerender } = render(
      <BulkActionBar count={0} countLabel="0 selected" clearLabel="Clear selection" onClear={onClear}>
        <BulkAction onClick={onRemove}>Remove</BulkAction>
      </BulkActionBar>,
    )
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument()
    rerender(
      <BulkActionBar
        count={2}
        countLabel="2 selected"
        clearLabel="Clear selection"
        onClear={onClear}
        aria-label="Bulk actions"
      >
        <BulkAction onClick={onRemove}>Remove</BulkAction>
      </BulkActionBar>,
    )
    const bar = screen.getByRole('toolbar', { name: 'Bulk actions' })
    expect(within(bar).getByText('2 selected')).toBeInTheDocument()
    await userEvent.click(within(bar).getByRole('button', { name: 'Remove' }))
    expect(onRemove).toHaveBeenCalledOnce()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClear).toHaveBeenCalledOnce()
  })
})
