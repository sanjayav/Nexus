/**
 * The sign-up waiting for its e-mail code, kept in sessionStorage so
 * /signup/verify survives a reload in the same tab (and nothing lingers once
 * the tab is closed). No password or code is ever stored here.
 */
import type { SignupPending } from './api'

const KEY = 'nexus.signup.pending'

export interface PendingSignup {
  verificationId: string
  email: string
  /** Epoch ms when the current code stops working. */
  expiresAt: number
  /** Epoch ms from which a new code may be requested. */
  resendAt: number
  /** Dev only: no e-mail provider, the code is 000000. */
  demo: boolean
}

export function pendingFromResponse(email: string, r: SignupPending, now = Date.now()): PendingSignup {
  return {
    verificationId: r.verificationId,
    email,
    expiresAt: now + r.expiresIn * 1000,
    resendAt: now + r.resendIn * 1000,
    demo: r.demo === true,
  }
}

function isPending(v: unknown): v is PendingSignup {
  if (!v || typeof v !== 'object') return false
  const p = v as Record<string, unknown>
  return (
    typeof p.verificationId === 'string' &&
    typeof p.email === 'string' &&
    typeof p.expiresAt === 'number' &&
    typeof p.resendAt === 'number' &&
    typeof p.demo === 'boolean'
  )
}

export function loadPending(): PendingSignup | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return isPending(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function savePending(p: PendingSignup): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    /* storage unavailable: the verify page falls back to router state */
  }
}

export function clearPending(): void {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    /* nothing to clear */
  }
}
