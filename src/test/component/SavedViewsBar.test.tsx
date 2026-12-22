/**
 * SavedViewsBar: lists views, applies the default on first load, and survives
 * a response that is not a list.
 */
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { vi } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import SavedViewsBar from '../../components/SavedViewsBar'

const view = (over: Record<string, unknown>) => ({
  id: 'v1',
  page: 'my-tasks',
  name: 'Overdue',
  filters: { status: 'overdue' },
  is_default: false,
  is_shared: false,
  user_id: 'u1',
  owned_by_me: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  ...over,
})

function renderBar(onApply = vi.fn()) {
  render(
    <MemoryRouter>
      <TestProviders>
        <SavedViewsBar page="my-tasks" filters={{ status: 'all' }} onApply={onApply} />
      </TestProviders>
    </MemoryRouter>,
  )
  return onApply
}

describe('<SavedViewsBar />', () => {
  it('lists the views and applies the default once', async () => {
    server.use(
      http.get('/api/org', () =>
        HttpResponse.json([view({}), view({ id: 'v2', name: 'Mine', is_default: true, filters: { status: 'mine' } })]),
      ),
    )
    const onApply = renderBar()
    expect((await screen.findAllByRole('button', { name: /Overdue/ })).length).toBeGreaterThan(0)
    await waitFor(() => expect(onApply).toHaveBeenCalledWith({ status: 'mine' }))
    expect(onApply).toHaveBeenCalledTimes(1)
  })

  it('treats a response that is not a list as no views', async () => {
    server.use(http.get('/api/org', () => HttpResponse.json({ entities: [], members: [] })))
    const onApply = renderBar()
    expect(await screen.findByRole('region', { name: 'Saved views' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Default' })).toBeInTheDocument()
    expect(onApply).not.toHaveBeenCalled()
  })
})
