/**
 * The home's "Search or ask" composer (src/features/home/lead/AskComposer):
 * hidden without an assistant, hands the typed or suggested question to the
 * assistant panel with the page scope, and shows the period and framework it
 * answers for.
 */
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../i18n'
import { TestProviders } from '../providers'
import AskComposer from '../../features/home/lead/AskComposer'
import { AssistantContext, type AssistantControls } from '../../lib/assistantSlot'

function renderComposer(controls: Partial<AssistantControls>, persona: 'contributor' | 'reviewer' | 'admin' = 'admin') {
  const value: AssistantControls = {
    available: true,
    open: false,
    toggle: () => {},
    close: () => {},
    ask: () => {},
    ...controls,
  }
  return render(
    <TestProviders>
      <AssistantContext.Provider value={value}>
        <AskComposer persona={persona} period="FY2026" framework="GRI Standards" />
      </AssistantContext.Provider>
    </TestProviders>,
  )
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
})

describe('<AskComposer />', () => {
  it('renders nothing when no assistant is mounted', () => {
    const { container } = renderComposer({ available: false })
    expect(container.querySelector('[data-home-block="ask"]')).toBeNull()
  })

  it('shows the period and framework as context and asks with the page scope on Enter', async () => {
    const ask = vi.fn()
    renderComposer({ ask })
    const context = screen.getByRole('list', { name: 'Answering for' })
    expect(context).toHaveTextContent('FY2026')
    expect(context).toHaveTextContent('GRI Standards')
    const field = screen.getByLabelText('Ask the AI assistant')
    expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled()
    await userEvent.type(field, 'How much water did we withdraw?{Enter}')
    expect(ask).toHaveBeenCalledWith('How much water did we withdraw?', 'page')
    expect(field).toHaveValue('')
  })

  it('keeps Shift+Enter for a new line', async () => {
    const ask = vi.fn()
    renderComposer({ ask })
    await userEvent.type(screen.getByLabelText('Ask the AI assistant'), 'One{Shift>}{Enter}{/Shift}two')
    expect(ask).not.toHaveBeenCalled()
  })

  it('offers three suggested questions that fit the persona', async () => {
    const ask = vi.fn()
    renderComposer({ ask }, 'contributor')
    const suggested = screen.getByRole('list', { name: 'Suggested questions' })
    expect(suggested.querySelectorAll('button')).toHaveLength(3)
    await userEvent.click(screen.getByRole('button', { name: 'What is due from me this week?' }))
    expect(ask).toHaveBeenCalledWith('What is due from me this week?', 'page')
  })

  it('speaks Chinese under zh', async () => {
    await i18n.changeLanguage('zh')
    renderComposer({}, 'reviewer')
    expect(screen.getByLabelText('向 AI 助手提问')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '哪些待办等待时间最长？' })).toBeInTheDocument()
  })
})
