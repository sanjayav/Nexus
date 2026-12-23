/**
 * Colour mode: dark is the default. A visitor who has not chosen gets dark
 * whatever the operating system prefers; a stored choice (light, dark, or an
 * explicit "follow the system") is honoured; only choices are persisted.
 */
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInThisContext } from 'node:vm'
import { vi } from 'vitest'
import { COLOR_MODE_STORAGE_KEY, DEFAULT_COLOR_MODE, readStoredColorMode } from '../../ui/colorMode'
import { ThemeProvider, useColorMode } from '../../ui/theme'

function Probe() {
  const { colorMode, resolvedColorMode, setColorMode } = useColorMode()
  return (
    <div>
      <output data-testid="mode">{colorMode}</output>
      <output data-testid="resolved">{resolvedColorMode}</output>
      <button onClick={() => setColorMode('light')}>light</button>
      <button onClick={() => setColorMode('auto')}>auto</button>
      <button onClick={() => setColorMode('dark')}>dark</button>
    </div>
  )
}

/** Make the "operating system" prefer light or dark. */
function systemPrefers(scheme: 'light' | 'dark') {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: query.includes(`prefers-color-scheme: ${scheme}`),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  )
}

const html = () => document.documentElement.getAttribute('data-color-mode')

beforeEach(() => {
  window.localStorage.clear()
  document.documentElement.removeAttribute('data-color-mode')
})
afterEach(() => vi.restoreAllMocks())

describe('default colour mode', () => {
  it('is dark', () => {
    expect(DEFAULT_COLOR_MODE).toBe('dark')
    expect(readStoredColorMode()).toBe('dark')
  })

  it('gives a first-time visitor dark even when the system prefers light, and stores nothing', () => {
    systemPrefers('light')
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    expect(screen.getByTestId('mode')).toHaveTextContent('dark')
    expect(screen.getByTestId('resolved')).toHaveTextContent('dark')
    expect(html()).toBe('dark')
    expect(window.localStorage.getItem(COLOR_MODE_STORAGE_KEY)).toBeNull()
  })

  it('honours a stored choice of light', () => {
    systemPrefers('dark')
    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, 'light')
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    expect(screen.getByTestId('resolved')).toHaveTextContent('light')
    expect(html()).toBe('light')
  })

  it('treats the "auto" that earlier builds wrote on every first visit as no choice', () => {
    systemPrefers('light')
    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, 'auto')
    expect(readStoredColorMode()).toBe('dark')
  })

  it('follows the system only when the user picked that, and remembers it', async () => {
    systemPrefers('light')
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'auto' }))
    expect(screen.getByTestId('mode')).toHaveTextContent('auto')
    expect(html()).toBe('light')
    expect(window.localStorage.getItem(COLOR_MODE_STORAGE_KEY)).toBe('system')
    expect(readStoredColorMode()).toBe('auto')
  })

  it('switches and persists light and dark', async () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'light' }))
    expect(html()).toBe('light')
    expect(window.localStorage.getItem(COLOR_MODE_STORAGE_KEY)).toBe('light')
    await userEvent.click(screen.getByRole('button', { name: 'dark' }))
    expect(html()).toBe('dark')
    expect(window.localStorage.getItem(COLOR_MODE_STORAGE_KEY)).toBe('dark')
  })

  it('keeps the browser chrome colour in step with the mode', async () => {
    const meta = document.createElement('meta')
    meta.name = 'theme-color'
    document.head.appendChild(meta)
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    expect(meta.content).toBe('#0b0d0c')
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: 'light' }))
    })
    expect(meta.content).toBe('#f4f6f5')
    meta.remove()
  })
})

describe('index.html (first paint)', () => {
  const page = readFileSync(join(__dirname, '..', '..', '..', 'index.html'), 'utf8')
  const script = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/.exec(page)?.[1] ?? ''

  /** Run the page's inline script against the current document and storage. */
  const boot = () => {
    runInThisContext(script)
  }

  it('ships dark as the markup default and paints the dark canvas before the stylesheet loads', () => {
    expect(page).toMatch(/<html[^>]*data-color-mode="dark"/)
    expect(page).toMatch(/html\s*\{\s*background-color:\s*#0b0d0c/)
    expect(page).toMatch(/<meta name="theme-color" content="#0b0d0c"/)
  })

  it('applies dark with nothing stored, whatever the system prefers', () => {
    systemPrefers('light')
    boot()
    expect(html()).toBe('dark')
  })

  it('applies a stored light choice, and the system setting only for an explicit "system"', () => {
    systemPrefers('light')
    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, 'light')
    boot()
    expect(html()).toBe('light')
    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, 'system')
    boot()
    expect(html()).toBe('light')
    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, 'auto')
    boot()
    expect(html()).toBe('dark')
  })

  it('links the Chinese web font only when the page is in Chinese', () => {
    const links = () => document.head.querySelectorAll('link[href="/fonts/nexus-sans-sc.css"]').length
    document.head.querySelectorAll('link[href="/fonts/nexus-sans-sc.css"]').forEach((l) => l.remove())
    window.localStorage.setItem('aeiforo_lng', 'en')
    document.documentElement.lang = 'en'
    boot()
    expect(links()).toBe(0)
    window.localStorage.setItem('aeiforo_lng', 'zh')
    boot()
    expect(links()).toBe(1)
    document.head.querySelectorAll('link[href="/fonts/nexus-sans-sc.css"]').forEach((l) => l.remove())
  })
})
