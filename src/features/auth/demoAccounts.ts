/**
 * Demo role accounts (db/seeds/demo). Clicking signs in for real against
 * /api/auth/login with the build's VITE_DEMO_PASSWORD; without that variable
 * the tiles are not rendered at all, so no known password ships.
 */
export const DEMO_PASSWORD: string = import.meta.env.VITE_DEMO_PASSWORD ?? ''
export const DEMO_TILES_ENABLED = DEMO_PASSWORD.length > 0

export const DEMO_ACCOUNTS = [
  { email: 'admin@aeiforo.com', role: 'ADM' },
  { email: 'so@aeiforo.com', role: 'GSO' },
  { email: 'tl@aeiforo.com', role: 'SL' },
  { email: 'fm@aeiforo.com', role: 'PM' },
  { email: 'maya@aeiforo.com', role: 'DC' },
  { email: 'narrator@aeiforo.com', role: 'NO' },
  { email: 'aud@aeiforo.com', role: 'AUD' },
] as const
