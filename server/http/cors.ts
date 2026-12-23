/**
 * CORS for the API. Production echoes the request Origin only when it is in
 * ALLOWED_ORIGINS (comma-separated, fully-qualified); development also allows
 * the local Vite origins. Never `*`, so credentials stay same-site.
 */
const DEV_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:3000']

export function allowedOrigins(env: Record<string, string | undefined> = process.env): string[] {
  const configured = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return env.NODE_ENV === 'production' ? configured : [...configured, ...DEV_ORIGINS]
}

export function cors(
  res: { setHeader: (k: string, v: string) => unknown },
  req?: { headers: { origin?: string | string[] } },
): void {
  const raw = req?.headers.origin
  const origin = Array.isArray(raw) ? raw[0] : raw
  if (origin && allowedOrigins().includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
  // X-UI-Language (and Accept-Language) carry the UI language for server-rendered text.
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept-Language,X-UI-Language')
  res.setHeader('Access-Control-Expose-Headers', 'X-Request-Id,Retry-After,X-RateLimit-Remaining')
  res.setHeader('Access-Control-Allow-Credentials', 'true')
}
