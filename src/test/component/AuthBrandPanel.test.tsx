import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import i18n from '../../i18n'
import BrandPanel from '../../features/auth/components/BrandPanel'

/** A desktop viewport whose user asked for reduced motion: every media query matches. */
function stubMatchMedia(matches: (query: string) => boolean) {
  const media = (query: string) => ({
    matches: matches(query),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => media(query) as unknown as MediaQueryList)
}

describe('<BrandPanel />', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders nothing below the desktop breakpoint', () => {
    stubMatchMedia(() => false)
    const { container } = render(<BrandPanel />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the value statement, three benefits and a decorative diagram on a desktop', async () => {
    stubMatchMedia(() => true)
    render(<BrandPanel />)
    expect(screen.getByRole('complementary', { name: 'What Nexus does' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'From source data to a signed-off report.' })).toBeInTheDocument()
    expect(screen.getAllByRole('listitem').map((li) => li.querySelector('p')?.textContent)).toEqual([
      'Collect once',
      'Checked as you go',
      'Drafted in one click',
    ])
    const canvas = await screen.findByTestId('brand-canvas')
    expect(canvas).toHaveAttribute('aria-hidden', 'true')
    // Reduced motion: the still composition, with no stage singled out.
    expect(canvas).toHaveAttribute('data-phase', 'all')
    expect(canvas).toHaveTextContent('Sustainability report')
  })

  it('is written in Chinese under zh', async () => {
    stubMatchMedia(() => true)
    await i18n.changeLanguage('zh')
    render(<BrandPanel />)
    expect(screen.getByRole('heading', { name: '从源头数据，到签批发布的报告' })).toBeInTheDocument()
    expect(await screen.findByText('可持续发展报告')).toBeInTheDocument()
  })
})
