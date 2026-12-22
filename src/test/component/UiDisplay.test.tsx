/**
 * Promoted ui primitives — display, upload and flows: HashValue, AvatarStack,
 * IconTile, FileDropZone, CodeInput, useCountdown/clock, ProgressRing,
 * DeltaBar, MeterList, ButtonLink, LifecycleStepper, ChoiceCard,
 * StepProgress/RailStep.
 */
import { useState } from 'react'
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { Calendar } from 'lucide-react'
import { vi } from 'vitest'
import {
  AvatarStack,
  ButtonLink,
  ChoiceCard,
  CodeInput,
  DeltaBar,
  FileDropZone,
  HashValue,
  IconTile,
  LifecycleStepper,
  MeterList,
  ProgressRing,
  RailStep,
  StepProgress,
  clock,
  useCountdown,
} from '../../ui'

describe('<HashValue />', () => {
  it('shows the whole value and copies it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(<HashValue value={'a'.repeat(64)} caption="Content hash" testId="h" />)
    expect(screen.getByTestId('h')).toHaveTextContent('a'.repeat(64))
    fireEvent.click(screen.getByRole('button', { name: 'Copy · Content hash' }))
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('a'.repeat(64)))
  })
})

describe('<AvatarStack />', () => {
  it('shows up to max faces and a "+n" chip', () => {
    const people = ['Ana Li', 'Bo Chen', 'Cy Wu', 'Di Ma'].map((name, i) => ({ id: i, name }))
    render(<AvatarStack people={people} max={2} moreLabel={(n) => `${n} more`} aria-label="In this room" />)
    expect(screen.getByRole('group', { name: 'In this room' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Ana Li' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '2 more' })).toHaveTextContent('+2')
  })
  it('renders nothing for an empty room', () => {
    const { container } = render(<AvatarStack people={[]} moreLabel={(n) => String(n)} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('<IconTile />', () => {
  it('is decorative', () => {
    const { container } = render(<IconTile icon={Calendar} tone="brand" />)
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('<FileDropZone />', () => {
  const file = (name: string) => new File(['x'], name, { type: 'text/csv' })

  it('takes one dropped file unless multiple', () => {
    const onFiles = vi.fn()
    render(<FileDropZone title="Drop the CSV" onFiles={onFiles} />)
    const zone = screen.getByRole('button', { name: 'Drop the CSV' })
    fireEvent.drop(zone, { dataTransfer: { files: [file('a.csv'), file('b.csv')] } })
    expect(onFiles).toHaveBeenCalledWith([expect.objectContaining({ name: 'a.csv' })])
  })

  it('accepts a picked file and ignores drops while busy', async () => {
    const onFiles = vi.fn()
    const { rerender } = render(
      <FileDropZone title="Drop" actionLabel="Choose file" inputLabel="Choose a CSV file" onFiles={onFiles} />,
    )
    await userEvent.upload(screen.getByLabelText('Choose a CSV file'), file('c.csv'))
    expect(onFiles).toHaveBeenLastCalledWith([expect.objectContaining({ name: 'c.csv' })])
    rerender(
      <FileDropZone title="Drop" actionLabel="Choose file" inputLabel="Choose a CSV file" onFiles={onFiles} busy />,
    )
    fireEvent.drop(screen.getByRole('button', { name: 'Choose file' }).parentElement!, {
      dataTransfer: { files: [file('d.csv')] },
    })
    expect(onFiles).toHaveBeenCalledTimes(1)
  })
})

function CodeHarness({ onComplete }: { onComplete: (v: string) => void }) {
  const [v, setV] = useState('')
  return <CodeInput id="c" label="Code" value={v} onChange={setV} onComplete={onComplete} />
}

describe('<CodeInput />', () => {
  it('keeps digits from a paste and completes once', async () => {
    const onComplete = vi.fn()
    render(<CodeHarness onComplete={onComplete} />)
    const input = screen.getByLabelText('Code')
    input.focus()
    await userEvent.paste('Code: 123 456')
    expect(input).toHaveValue('123456')
    expect(onComplete).toHaveBeenCalledExactlyOnceWith('123456')
  })
})

describe('useCountdown / clock', () => {
  afterEach(() => vi.useRealTimers())
  it('ticks down to zero', () => {
    vi.useFakeTimers()
    const until = Date.now() + 2500
    const { result } = renderHook(() => useCountdown(until))
    expect(result.current).toBe(3)
    act(() => {
      vi.advanceTimersByTime(3000)
    })
    expect(result.current).toBe(0)
  })
  it('formats m:ss', () => {
    expect(clock(75)).toBe('1:15')
    expect(clock(5)).toBe('0:05')
  })
})

describe('<ProgressRing />', () => {
  it('is an image with its label, decorative without one', () => {
    const { rerender } = render(
      <ProgressRing value={3} max={7} label="3 of 7 done">
        <span>3/7</span>
      </ProgressRing>,
    )
    expect(screen.getByRole('img', { name: '3 of 7 done' })).toBeInTheDocument()
    rerender(<ProgressRing value={3} max={7} />)
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })
})

describe('<DeltaBar />', () => {
  it('extends right for increases and left for decreases, saturating at the cap', () => {
    const { rerender } = render(<DeltaBar value={25} cap={50} />)
    const fill = () => screen.getByTestId('delta-bar').lastElementChild as HTMLElement
    expect(fill().style.left).toBe('50%')
    expect(fill().style.width).toBe('25%')
    rerender(<DeltaBar value={-200} cap={50} />)
    expect(fill().style.width).toBe('50%')
    expect(fill().style.left).toBe('0%')
  })
})

describe('<MeterList />', () => {
  it('lists rows with exact numbers and notes, or the empty text', () => {
    const { rerender } = render(
      <MeterList
        title="By rule"
        empty="Nothing flagged"
        rows={[{ key: 'a', label: 'Spike', value: 4, tone: 'danger', note: '2 critical' }]}
      />,
    )
    expect(screen.getByRole('region', { name: 'By rule' })).toHaveTextContent('Spike2 critical4')
    rerender(<MeterList title="By rule" empty="Nothing flagged" rows={[]} />)
    expect(screen.getByText('Nothing flagged')).toBeInTheDocument()
  })
})

describe('<ButtonLink />', () => {
  it('is a router link or an external link in a new tab', () => {
    render(
      <MemoryRouter>
        <ButtonLink to="/reports" variant="primary">
          Open
        </ButtonLink>
        <ButtonLink href="https://example.com/r.pdf" newTab>
          PDF
        </ButtonLink>
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/reports')
    expect(screen.getByRole('link', { name: 'PDF' })).toHaveAttribute('target', '_blank')
  })
})

describe('<LifecycleStepper />', () => {
  const steps = ['Draft', 'Review', 'Sign-off', 'Locked'].map((l) => ({ id: l.toLowerCase(), label: l }))

  it('marks the current step and announces each state (track)', () => {
    render(<LifecycleStepper steps={steps} current={1} aria-label="Lifecycle" />)
    const list = screen.getByRole('list', { name: 'Lifecycle' })
    const items = list.querySelectorAll('li')
    expect(items[1]).toHaveAttribute('aria-current', 'step')
    expect(items[0]).toHaveTextContent('Draft — done')
    expect(items[3]).toHaveTextContent('Locked — not reached yet')
  })

  it('draws the freeze point and reads every reached step as done when complete (inline)', () => {
    render(
      <LifecycleStepper
        variant="inline"
        steps={steps}
        current={3}
        complete
        lockBefore="sign-off"
        lockLabel="Frozen from here"
        aria-label="Report"
      />,
    )
    expect(screen.getByTitle('Frozen from here')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Report' }).querySelector('[aria-current]')).toBeNull()
    expect(screen.getByText('Locked').textContent).toContain('done')
  })
})

describe('<ChoiceCard />', () => {
  it('is a radio with its checked state', async () => {
    const onClick = vi.fn()
    render(
      <div role="radiogroup" aria-label="Type">
        <ChoiceCard role="radio" checked={false} onClick={onClick} label="Numeric" hint="A number" />
      </div>,
    )
    const radio = screen.getByRole('radio', { name: /Numeric/ })
    expect(radio).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(radio)
    expect(onClick).toHaveBeenCalledOnce()
  })
})

describe('<StepProgress /> + <RailStep />', () => {
  it('counts finished steps and disables later ones', () => {
    render(
      <>
        <StepProgress steps={[true, false, false]} />
        <RailStep num={2} title="Choose a unit" disabled>
          body
        </RailStep>
      </>,
    )
    expect(screen.getByRole('progressbar', { name: '1 of 3 steps done' })).toHaveAttribute('aria-valuenow', '1')
    expect(screen.getByRole('heading', { name: 'Choose a unit' }).closest('section')).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })
})
