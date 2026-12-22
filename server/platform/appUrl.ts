/**
 * The public origin of the SPA, for every URL the server prints into a
 * published artefact: verification links and QR codes on report PDFs, share
 * links, the candidate-PDF footer.
 *
 * It comes ONLY from APP_BASE_URL. Never from the request (Host,
 * X-Forwarded-Host/Proto) or a client-supplied field: a frozen, signed report
 * must not carry an attacker-chosen verification domain.
 *
 *   production  APP_BASE_URL is required and must be https; otherwise every
 *               call answers 503 config_missing (nothing is published with a
 *               wrong link).
 *   elsewhere   unset → http://localhost:5173 (the Vite dev server).
 */
import { AppError } from '../http/errors.js'

type Env = Record<string, string | undefined>

export const DEV_APP_BASE_URL = 'http://localhost:5173'

export function appBaseUrl(env: Env = process.env): string {
  const raw = (env.APP_BASE_URL ?? '').trim()
  const production = env.NODE_ENV === 'production'
  if (!raw) {
    if (production) throw new AppError(503, 'config_missing', { log: 'APP_BASE_URL is not set' })
    return DEV_APP_BASE_URL
  }
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new AppError(503, 'config_missing', { log: 'APP_BASE_URL is not a URL' })
  }
  if (url.protocol !== 'https:' && (production || url.protocol !== 'http:')) {
    throw new AppError(503, 'config_missing', { log: 'APP_BASE_URL must be https in production' })
  }
  if (url.search || url.hash || url.username || url.password) {
    throw new AppError(503, 'config_missing', { log: 'APP_BASE_URL must be a bare origin (optionally with a path)' })
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '')
}
