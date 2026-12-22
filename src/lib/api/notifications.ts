/** In-app notifications (api/org notification views, api/notifications inbox). */
import { request } from '../http/client'

export interface Notification {
  id: string
  kind: string
  subject: string
  body: string | null
  route: string | null
  related_assignment_id: string | null
  read_at: string | null
  created_at: string
}

export const notificationsApi = {
  async unreadNotificationCount(): Promise<number> {
    const r = await request<{ unread: number }>('/org?view=notification-count')
    return r.unread
  },
  async markNotificationRead(id: string | 'all'): Promise<void> {
    await request('/org', { method: 'POST', json: { action: 'mark-notification-read', id } })
  },
  /** Paginated inbox — hits the dedicated /api/notifications endpoint which
   *  supports `limit`, `offset`, and per-kind filtering. */
  async inboxNotifications(opts?: { limit?: number; offset?: number; kind?: string }): Promise<{
    notifications: Notification[]
    unread: number
    total: number
    limit: number
    offset: number
  }> {
    const qs = new URLSearchParams()
    if (opts?.limit != null) qs.set('limit', String(opts.limit))
    if (opts?.offset != null) qs.set('offset', String(opts.offset))
    if (opts?.kind) qs.set('kind', opts.kind)
    const suffix = qs.toString() ? `?${qs}` : ''
    return request(`/notifications${suffix}`)
  },
  async markAllNotificationsRead(): Promise<void> {
    await request('/notifications', { method: 'POST', json: { action: 'mark-all-read' } })
  },
}
