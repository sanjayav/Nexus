/**
 * Feature-level shared components (src/components/shared, src/components/factors):
 * the pieces promoted out of single features so every page renders them the same way.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../../i18n'
import SaveStatus from '../../components/shared/SaveStatus'
import ReasonDialog from '../../components/shared/ReasonDialog'
import ReturnedNote from '../../components/shared/ReturnedNote'
import WaitingAge from '../../components/shared/WaitingAge'
import RevokeButton from '../../components/shared/RevokeButton'
import ScopeTag from '../../components/shared/ScopeTag'
import RolePicker from '../../components/shared/RolePicker'
import { useRowKeyboard } from '../../components/shared/useRowKeyboard'
import {
  BuiltInFactorProvenance,
  FALLBACK_SOURCE,
  LibraryFactorProvenance,
  readBreakdown,
} from '../../components/factors'

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('<SaveStatus />', () => {
  it('says nothing before the first save, then saving, then saved', () => {
    const { rerender } = render(<SaveStatus state="idle" />)
    expect(screen.getByTestId('save-status')).toHaveAttribute('data-state', 'idle')
    expect(screen.getByRole('status')).toHaveTextContent('')
    rerender(<SaveStatus state="saving" />)
    expect(screen.getByRole('status')).toHaveTextContent('Saving…')
    rerender(<SaveStatus state="saved" savedAt={Date.now()} />)
    expect(screen.getByRole('status')).toHaveTextContent('Saved · just now')
  })

  it('offers a retry when the save failed', async () => {
    const onRetry = vi.fn()
    render(<SaveStatus state="error" error="Network down" onRetry={onRetry} />)
    expect(screen.getByRole('status')).toHaveTextContent("Couldn't save")
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('reads in Chinese', async () => {
    await act(() => i18n.changeLanguage('zh'))
    render(<SaveStatus state="dirty" />)
    expect(screen.getByRole('status')).toHaveTextContent('有未保存的更改')
  })
})

describe('<ReasonDialog />', () => {
  const base = {
    open: true,
    title: 'Dismiss anomaly',
    body: 'The reason is kept in the audit log.',
    label: 'Reason',
    confirmLabel: 'Dismiss',
    onCancel: () => {},
  }

  it('keeps confirm disabled until the reason is long enough, then sends it trimmed', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    render(<ReasonDialog {...base} onConfirm={onConfirm} minLength={10} />)
    const confirm = screen.getByRole('button', { name: 'Dismiss' })
    expect(confirm).toBeDisabled()
    expect(screen.getByText('0 / 10 characters minimum')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Reason'), '  Known seasonal spike  ')
    expect(confirm).toBeEnabled()
    await userEvent.click(confirm)
    expect(onConfirm).toHaveBeenCalledWith('Known seasonal spike')
  })

  it('stays open and shows the error when the save fails', async () => {
    const onConfirm = vi.fn().mockRejectedValue(new Error('Server said no'))
    render(<ReasonDialog {...base} onConfirm={onConfirm} minLength={3} />)
    await userEvent.type(screen.getByLabelText('Reason'), 'duplicate row')
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Server said no')
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument()
  })
})

describe('<ReturnedNote />', () => {
  it('card: captions the reviewer and quotes the note', () => {
    render(<ReturnedNote note="March invoice missing" by="David Chen" />)
    expect(screen.getByText('Note from David Chen')).toBeInTheDocument()
    expect(screen.getByText('“March invoice missing”')).toBeInTheDocument()
  })

  it('strip: one line with the reviewer’s name', () => {
    render(<ReturnedNote note="March invoice missing" by="David Chen" variant="strip" />)
    expect(screen.getByText('David Chen: March invoice missing')).toBeInTheDocument()
  })

  it('says so when work came back without a note', () => {
    render(<ReturnedNote note="  " variant="inline" />)
    expect(screen.getByText(/Sent back without a note/)).toBeInTheDocument()
  })

  it('uses full-width punctuation in Chinese', async () => {
    await act(() => i18n.changeLanguage('zh'))
    render(<ReturnedNote note="缺少 3 月电费发票" by="李明轩" variant="strip" />)
    expect(screen.getByText('李明轩：缺少 3 月电费发票')).toBeInTheDocument()
  })
})

describe('<WaitingAge />', () => {
  it('words the wait in hours, then days, and colours it by lateness', () => {
    const { rerender, container } = render(<WaitingAge hours={5} />)
    expect(container).toHaveTextContent('5 hours')
    rerender(<WaitingAge hours={200} />)
    expect(container).toHaveTextContent('8 days')
    expect(container.querySelector('span')).toHaveStyle({ color: 'var(--status-danger)' })
  })

  it('pill variant reads "Waiting …"; nothing for an unknown age', () => {
    const { rerender, container } = render(<WaitingAge hours={50} variant="pill" />)
    expect(container).toHaveTextContent('Waiting 2 days')
    rerender(<WaitingAge hours={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('<RevokeButton /> and <ScopeTag />', () => {
  it('revokes once and blocks repeat clicks while busy', async () => {
    const onClick = vi.fn()
    const { rerender } = render(
      <RevokeButton label="Revoke" ariaLabel="Revoke key ci-deploy" busy={false} onClick={onClick} />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Revoke key ci-deploy' }))
    expect(onClick).toHaveBeenCalledTimes(1)
    rerender(<RevokeButton label="Revoke" ariaLabel="Revoke key ci-deploy" busy onClick={onClick} />)
    expect(screen.getByRole('button', { name: 'Revoke key ci-deploy' })).toBeDisabled()
  })

  it('shows an identifier verbatim', () => {
    render(<ScopeTag>data.read</ScopeTag>)
    expect(screen.getByText('data.read')).toHaveClass('font-mono')
  })
})

describe('<RolePicker />', () => {
  const roles = [
    { id: 'r-viewer', slug: 'viewer', name: 'Viewer', description: 'Reads' },
    { id: 'r-admin', slug: 'platform_admin', name: 'Platform admin', description: 'Sets up' },
    { id: 'r-dc', slug: 'data_contributor', name: 'Data contributor', description: 'Enters data' },
    { id: 'r-custom', slug: 'esg_intern', name: 'ESG intern', description: 'Helps out' },
  ]

  it('groups roles by data scope, in role order, and reports the choice', async () => {
    const onChange = vi.fn()
    const { container } = render(<RolePicker legend="Role" roles={roles} value="r-dc" onChange={onChange} />)
    const org = container.querySelector('[data-scope="org"]') as HTMLElement
    const unit = container.querySelector('[data-scope="entity"]') as HTMLElement
    expect(within(org).getByText('Whole organisation')).toBeInTheDocument()
    expect(within(unit).getByText('Assigned units only')).toBeInTheDocument()
    // Custom roles default to unit scope and sort after the system roles.
    const unitRadios = within(unit)
      .getAllByRole('radio')
      .map((r) => (r as HTMLInputElement).value)
    expect(unitRadios).toEqual(['r-dc', 'r-custom'])
    expect(screen.getByRole('radio', { checked: true })).toHaveAttribute('value', 'r-dc')
    await userEvent.click(within(unit).getByText('ESG intern'))
    expect(onChange).toHaveBeenCalledWith('r-custom')
  })
})

function KeyboardList({ onRead }: { onRead: (id: string) => void }) {
  const ref = useRowKeyboard({ rowAttribute: 'test-row', actions: { e: onRead } })
  return (
    <div ref={ref}>
      <input aria-label="Search" />
      {['a', 'b', 'c'].map((id) => (
        <button key={id} type="button" data-test-row={id}>
          Row {id}
        </button>
      ))}
    </div>
  )
}

describe('useRowKeyboard', () => {
  it('moves with J/K and arrows, runs row actions, and ignores typing', () => {
    const onRead = vi.fn()
    render(<KeyboardList onRead={onRead} />)
    fireEvent.keyDown(document.body, { key: 'j' })
    expect(screen.getByRole('button', { name: 'Row a' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowDown' })
    expect(screen.getByRole('button', { name: 'Row b' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'e' })
    expect(onRead).toHaveBeenCalledWith('b')
    fireEvent.keyDown(document.activeElement as Element, { key: 'k' })
    expect(screen.getByRole('button', { name: 'Row a' })).toHaveFocus()
    const search = screen.getByLabelText('Search')
    search.focus()
    fireEvent.keyDown(search, { key: 'j' })
    expect(search).toHaveFocus()
  })
})

describe('factor provenance', () => {
  it('names a library factor’s value, publisher and region', () => {
    render(
      <LibraryFactorProvenance
        ef={{
          scope: 3,
          co2e_per_unit: 0.233,
          unit: 'kgCO2e/kWh',
          fuel_or_activity: 'Electricity',
          source: 'DEFRA',
          source_version: '2024',
          region: 'GB',
        }}
      />,
    )
    expect(screen.getByText('Electricity')).toBeInTheDocument()
    expect(screen.getByText(/DEFRA/)).toBeInTheDocument()
  })

  it('calls out the illustrative fallback factor', () => {
    render(<LibraryFactorProvenance ef={{ scope: 3, co2e_per_unit: 1, source: FALLBACK_SOURCE }} />)
    expect(screen.getByText('No matching emission factor in your library')).toBeInTheDocument()
    expect(screen.queryByText('Factor')).not.toBeInTheDocument()
  })

  it('reads a method’s working into a built-in factor and display rows', async () => {
    const { factor, rows } = readBreakdown(i18n.t, { tonne_km: 1200, ef_kgCO2e_per_tkm: 0.105 })
    expect(factor).toMatchObject({ kind: 'ef', value: 0.105 })
    expect(rows.map((r) => r.key)).toEqual(['tonne_km'])
    render(<BuiltInFactorProvenance factor={factor!} note={undefined} />)
    await waitFor(() => expect(screen.getByText('0.105')).toBeInTheDocument())
  })
})
