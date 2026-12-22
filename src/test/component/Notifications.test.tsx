/**
 * /inbox (src/features/notifications/Notifications): load, empty, error, the
 * "all caught up" state, mark read (button and keyboard) and mark all read
 * against a mocked /api/notifications.
 */
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../server'
import { TestProviders } from '../providers'
import NotificationsPage from '../../features/notifications/Notifications'
import NotificationsBell from '../../app/shell/NotificationsBell'
import type { Notification } from '../../lib/api/notifications'

const now = Date.now()
function note(over: Partial<Notification>): Notification {
  return {
    id: 'n1',
    kind: 'review_requested',
    subject: 'Scope 1 is ready for review',
    body: 'Maya submitted 305-1.',
    route: null,
    related_assignment_id: null,
    read_at: null,
    created_at: new Date(now - 60_000).toISOString(),
    ...over,
  }
}

function mockInbox(rows: Notification[] | 'error') {
  const posts: Array<{ url: string; body: unknown }> = []
  server.use(
    http.get('/api/notifications', () =>
      rows === 'error'
        ? HttpResponse.json({ error: 'boom', code: 'server_error' }, { status: 500 })
        : HttpResponse.json({
            notifications: rows,
            unread: rows.filter((r) => !r.read_at).length,
            total: rows.length,
            limit: 20,
            offset: 0,
          }),
    ),
    http.post('/api/notifications', async ({ request }) => {
      posts.push({ url: '/api/notifications', body: await request.json() })
      return HttpResponse.json({ ok: true })
    }),
    http.post('/api/org', async ({ request }) => {
      posts.push({ url: '/api/org', body: await request.json() })
      return HttpResponse.json({ ok: true })
    }),
  )
  return posts
}

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/inbox']}>
      <TestProviders>
        <NotificationsPage />
      </TestProviders>
    </MemoryRouter>,
  )

const ROWS = [
  note({ id: 'n1' }),
  note({ id: 'n2', kind: 'mention', subject: 'Jane mentioned you', body: null }),
  note({ id: 'n3', kind: 'approved', subject: 'Scope 2 approved', read_at: new Date(now - 30_000).toISOString() }),
]

describe('Inbox', () => {
  it('loads notifications grouped by day with unread counts', async () => {
    mockInbox(ROWS)
    renderPage()
    expect(await screen.findByText('Scope 1 is ready for review')).toBeInTheDocument()
    expect(screen.getByText('2 unread · 3 in total')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Today/ })).toBeInTheDocument()
    expect(screen.getAllByText('Unread:')).toHaveLength(2)
  })

  it('shows the empty state when there is nothing at all', async () => {
    mockInbox([])
    renderPage()
    expect(await screen.findByText('No notifications yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open My tasks' })).toHaveAttribute('href', '/my-tasks')
  })

  it('shows an error with retry when the inbox fails to load', async () => {
    mockInbox('error')
    renderPage()
    expect(await screen.findByText(/load your inbox/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /try again|retry/i })).toBeInTheDocument()
  })

  it('says all caught up under Unread when everything is read', async () => {
    mockInbox([note({ read_at: new Date().toISOString() })])
    renderPage()
    await screen.findByText('Scope 1 is ready for review')
    await userEvent.click(screen.getByRole('tab', { name: /Unread/ }))
    expect(await screen.findByText(/all caught up/)).toBeInTheDocument()
  })

  it('marks one read with the row action and another with the E key', async () => {
    const posts = mockInbox(ROWS)
    renderPage()
    await screen.findByText('Scope 1 is ready for review')
    await userEvent.click(screen.getAllByRole('button', { name: 'Mark read' })[0])
    await waitFor(() =>
      expect(posts).toContainEqual({ url: '/api/org', body: { action: 'mark-notification-read', id: 'n1' } }),
    )
    expect(screen.getAllByText('Unread:')).toHaveLength(1)

    // J moves to the first row, J again to the second, E marks it read.
    await userEvent.keyboard('jj')
    await userEvent.keyboard('e')
    await waitFor(() =>
      expect(posts).toContainEqual({ url: '/api/org', body: { action: 'mark-notification-read', id: 'n2' } }),
    )
  })

  it('marks everything read', async () => {
    const posts = mockInbox(ROWS)
    renderPage()
    await screen.findByText('Scope 1 is ready for review')
    await userEvent.click(screen.getByRole('button', { name: /Mark all read/ }))
    await waitFor(() => expect(posts).toContainEqual({ url: '/api/notifications', body: { action: 'mark-all-read' } }))
  })

  it("keeps the shell's unread badge in step with the inbox", async () => {
    let unread = 2
    mockInbox(ROWS)
    server.use(
      http.get('/api/org', ({ request }) =>
        new URL(request.url).searchParams.get('view') === 'notification-count'
          ? HttpResponse.json({ unread })
          : HttpResponse.json([]),
      ),
      http.post('/api/notifications', () => {
        unread = 0
        return HttpResponse.json({ ok: true })
      }),
    )
    render(
      <MemoryRouter initialEntries={['/inbox']}>
        <TestProviders>
          <NotificationsBell />
          <NotificationsPage />
        </TestProviders>
      </MemoryRouter>,
    )
    const bell = await screen.findByRole('button', { name: 'Notifications, 2 unread' })
    await userEvent.click(screen.getByRole('button', { name: 'Mark all read' }))
    await waitFor(() => expect(bell).toHaveAccessibleName('Notifications, 0 unread'))
  })
})
