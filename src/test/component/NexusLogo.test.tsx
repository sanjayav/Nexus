/**
 * The Nexus mark and wordmark, and the animated marks that ship with the kit.
 */
import { render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { AnimatedArrow, AnimatedCheck, LoadingMark, NexusLogo, NexusMark, NexusWordmark, Switch } from '../../ui'

describe('<NexusMark />', () => {
  it('draws two stems in the text colour, one accent link and two accent nodes', () => {
    const { container } = render(<NexusMark />)
    const svg = container.querySelector('svg')
    expect(svg).toHaveAttribute('viewBox', '0 0 24 24')
    const stems = container.querySelectorAll('.nexus-mark-stem')
    expect(stems).toHaveLength(2)
    stems.forEach((s) => expect(s).toHaveAttribute('stroke', 'currentColor'))
    expect(container.querySelector('.nexus-mark-link')?.getAttribute('stroke')).toContain('--color-accent')
    const nodes = container.querySelectorAll('.nexus-mark-node')
    expect(nodes).toHaveLength(2)
    nodes.forEach((n) => expect(n.getAttribute('fill')).toContain('--color-accent'))
  })

  it('takes a pixel size and a class, and is decorative unless it is given a title', () => {
    const { container, rerender } = render(<NexusMark size={16} className="text-red" />)
    const svg = container.querySelector('svg')
    expect(svg).toHaveAttribute('width', '16')
    expect(svg).toHaveAttribute('height', '16')
    expect(svg).toHaveClass('text-red')
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    rerender(<NexusMark title="Nexus" />)
    expect(screen.getByRole('img', { name: 'Nexus' })).toBeInTheDocument()
  })

  it('plays the draw-in only when asked', () => {
    const { container, rerender } = render(<NexusMark />)
    expect(container.querySelector('svg')).not.toHaveAttribute('data-animated')
    rerender(<NexusMark animated />)
    expect(container.querySelector('svg')).toHaveAttribute('data-animated')
    // Each stroke carries pathLength=1 so one dash value draws it.
    container.querySelectorAll('path').forEach((p) => expect(p).toHaveAttribute('pathLength', '1'))
  })
})

describe('<NexusLogo />', () => {
  it('sets the mark next to the untranslated product name', () => {
    const { container } = render(<NexusLogo size={32} animated />)
    expect(screen.getByText('Nexus')).toBeInTheDocument()
    const svg = container.querySelector('svg')
    expect(svg).toHaveAttribute('width', '32')
    expect(svg).toHaveAttribute('data-animated')
    expect(container.firstElementChild).toHaveAttribute('data-animated')
  })

  it('backs the lockup wordmark', () => {
    const { container } = render(<NexusWordmark size="lg" />)
    expect(screen.getByText('Nexus')).toBeInTheDocument()
    expect(container.querySelector('svg.nexus-mark')).toBeInTheDocument()
  })

  it('matches the favicon: same geometry on an ink tile', () => {
    const favicon = readFileSync(join(__dirname, '..', '..', '..', 'public', 'favicon.svg'), 'utf8')
    expect(favicon).toContain('#4AD496')
    expect(favicon).not.toMatch(/linearGradient|#2343C4/i)
    expect((favicon.match(/<circle/g) ?? []).length).toBe(2)
  })
})

describe('animated marks', () => {
  it('AnimatedCheck draws on mount by default and can render already drawn', () => {
    const { container, rerender } = render(<AnimatedCheck />)
    expect(container.querySelector('path.nx-draw')).toHaveAttribute('data-play')
    rerender(<AnimatedCheck play={false} filled />)
    expect(container.querySelector('path.nx-draw')).not.toHaveAttribute('data-play')
    expect(container.querySelector('circle')).toBeInTheDocument()
  })

  it('AnimatedArrow is a chevron with a shaft that the hover state extends', () => {
    const { container } = render(<AnimatedArrow />)
    expect(container.querySelector('svg')).toHaveClass('nx-arrow')
    expect(container.querySelector('.nx-arrow-shaft')).toBeInTheDocument()
    expect(container.querySelector('.nx-arrow-head')).toBeInTheDocument()
  })

  it('LoadingMark announces itself as a status when it has a name', () => {
    render(<LoadingMark title="Generating" />)
    expect(screen.getByRole('status', { name: 'Generating' })).toBeInTheDocument()
  })
})

describe('<Switch />', () => {
  it('is a switch that reports its state and toggles on click', async () => {
    const { default: userEvent } = await import('@testing-library/user-event')
    const onChange = vi.fn()
    render(<Switch checked={false} onChange={onChange} label="Email alerts" />)
    const sw = screen.getByRole('switch', { name: 'Email alerts' })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(sw)
    expect(onChange).toHaveBeenCalledWith(true)
  })
})
