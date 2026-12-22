/**
 * Client IP, for rate limits and audit rows.
 *
 * Which proxy headers to trust (NEXUS_TRUSTED_PROXY):
 *   'vercel'  — Vercel's edge overwrites x-forwarded-for / sets x-real-ip, so
 *               they are trustworthy. Default when running on Vercel (VERCEL=1).
 *   '<n>'     — n trusted reverse proxies: take the n-th address from the RIGHT
 *               of x-forwarded-for (entries left of that are client-controlled).
 *   'none'    — default elsewhere: ignore forwarding headers, use the socket
 *               peer. A client-supplied X-Forwarded-For then never picks its
 *               own rate-limit bucket.
 */
type Env = Record<string, string | undefined>

export function trustedProxyMode(env: Env = process.env): 'vercel' | 'none' | number {
  const raw = (env.NEXUS_TRUSTED_PROXY ?? '').trim().toLowerCase()
  if (raw === 'vercel') return 'vercel'
  if (raw === 'none' || raw === 'false' || raw === '0') return 'none'
  if (/^[1-9]\d*$/.test(raw)) return Number(raw)
  return env.VERCEL === '1' ? 'vercel' : 'none'
}

export interface IpRequest {
  headers: Record<string, string | string[] | undefined>
  socket?: { remoteAddress?: string | null } | null
}

export function clientIp(req: IpRequest, env: Env = process.env): string {
  const mode = trustedProxyMode(env)
  const header = (name: string): string | undefined => {
    const v = req.headers[name]
    return Array.isArray(v) ? v.join(',') : v
  }
  const peer = req.socket?.remoteAddress || 'unknown'
  if (mode === 'none') return peer
  if (mode === 'vercel') {
    const real = header('x-real-ip')?.trim()
    if (real) return real
    const first = header('x-forwarded-for')?.split(',')[0]?.trim()
    return first || peer
  }
  const hops = (header('x-forwarded-for') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  // With n trusted proxies, the last n entries were appended by them; the one
  // before is the address the first trusted proxy saw.
  const idx = hops.length - mode
  return idx >= 0 && hops[idx] ? hops[idx] : peer
}
