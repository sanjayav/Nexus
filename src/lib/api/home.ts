/** Persona home (api/dashboard/home.ts): read by My Day, the shell's cycle spine and badges, My tasks and the review queue. */
import type { HomeResponse } from '../../../shared/home'
import { request } from '../http/client'

export const home = {
  get: () => request<HomeResponse>('/dashboard/home'),
  /** 催办: one manual reminder per item per 24 h (429 chase_too_soon otherwise). */
  chase: (id: string) =>
    request<{ ok: true }>('/org', { method: 'POST', body: JSON.stringify({ action: 'chase-assignment', id }) }),
}
