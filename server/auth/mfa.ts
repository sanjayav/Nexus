/**
 * TOTP second factor: enrollment, and the code check shared by /api/auth/mfa/verify (login step 2) and
 * /api/auth/mfa/disable (step-up: turning MFA off needs password AND a code).
 */
import crypto from 'crypto'
import * as OTPAuth from 'otpauth'
import type { Sql } from '../platform/db.js'
import { decrypt, encrypt } from '../platform/crypto.js'

interface RecoveryEntry {
  hash: string
  used: boolean
}

export type MfaCheck = { ok: true; usedRecovery: boolean } | { ok: false; reason: 'not_enabled' | 'invalid_code' }

/** Verifies `code` (TOTP ±1 step, else a single-use recovery code, which is consumed). */
export async function checkMfaCode(sql: Sql, userId: string, label: string, rawCode: string): Promise<MfaCheck> {
  const code = rawCode.replace(/\s+/g, '')
  const rows = (await sql`
    SELECT secret_enc, enabled, recovery_codes_enc FROM user_mfa WHERE user_id = ${userId} LIMIT 1
  `) as Array<{ secret_enc: string; enabled: boolean; recovery_codes_enc: string | null }>
  const mfa = rows[0]
  if (!mfa || !mfa.enabled) return { ok: false, reason: 'not_enabled' }

  if (/^\d{6,8}$/.test(code)) {
    if (totpFor(label, decrypt(mfa.secret_enc)).validate({ token: code, window: 1 }) !== null) {
      await sql`UPDATE user_mfa SET last_used_at = now() WHERE user_id = ${userId}`
      return { ok: true, usedRecovery: false }
    }
  }

  if (mfa.recovery_codes_enc) {
    const list = JSON.parse(decrypt(mfa.recovery_codes_enc)) as RecoveryEntry[]
    const candidate = Buffer.from(crypto.createHash('sha256').update(code.toLowerCase()).digest('hex'), 'hex')
    for (const entry of list) {
      if (entry.used) continue
      const stored = Buffer.from(entry.hash, 'hex')
      if (stored.length === candidate.length && crypto.timingSafeEqual(stored, candidate)) {
        entry.used = true
        await sql`UPDATE user_mfa SET recovery_codes_enc = ${encrypt(JSON.stringify(list))}, last_used_at = now() WHERE user_id = ${userId}`
        return { ok: true, usedRecovery: true }
      }
    }
  }
  return { ok: false, reason: 'invalid_code' }
}

const totpFor = (label: string, secretBase32: string) =>
  new OTPAuth.TOTP({
    issuer: 'Nexus',
    label,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  })

export interface Enrollment {
  otpauthUri: string
  secret: string
  recoveryCodes: string[]
}

/**
 * Start (or restart) TOTP enrollment: a pending 160-bit secret plus ten
 * single-use recovery codes (only their SHA-256 hashes are stored, encrypted).
 * Calling again before verify-enroll rotates the pending secret.
 */
export async function startEnrollment(sql: Sql, userId: string, label: string): Promise<Enrollment> {
  const secret = new OTPAuth.Secret({ size: 20 })
  const otpauthUri = new OTPAuth.TOTP({
    issuer: 'Nexus',
    label,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret,
  }).toString()
  const recoveryCodes: string[] = []
  const hashed: RecoveryEntry[] = []
  for (let i = 0; i < 10; i++) {
    const raw = crypto.randomBytes(5).toString('hex')
    recoveryCodes.push(raw)
    hashed.push({ hash: crypto.createHash('sha256').update(raw).digest('hex'), used: false })
  }
  await sql`
    INSERT INTO user_mfa (user_id, secret_enc, enabled, recovery_codes_enc)
    VALUES (${userId}, ${encrypt(secret.base32)}, false, ${encrypt(JSON.stringify(hashed))})
    ON CONFLICT (user_id) DO UPDATE
      SET secret_enc = EXCLUDED.secret_enc, recovery_codes_enc = EXCLUDED.recovery_codes_enc,
          enabled = false, last_used_at = NULL
      WHERE user_mfa.enabled = false
  `
  return { otpauthUri, secret: secret.base32, recoveryCodes }
}

/** True when `code` matches the pending secret (±1 step); then MFA is switched on. */
export async function confirmEnrollment(
  sql: Sql,
  userId: string,
  label: string,
  secretEnc: string,
  rawCode: string,
): Promise<boolean> {
  const code = rawCode.replace(/\s+/g, '')
  if (totpFor(label, decrypt(secretEnc)).validate({ token: code, window: 1 }) === null) return false
  await sql`UPDATE user_mfa SET enabled = true, last_used_at = now() WHERE user_id = ${userId}`
  return true
}

export async function removeMfa(sql: Sql, userId: string): Promise<void> {
  await sql`DELETE FROM user_mfa WHERE user_id = ${userId}`
}
