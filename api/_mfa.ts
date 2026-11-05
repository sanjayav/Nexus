/**
 * TOTP / recovery-code check shared by /api/auth/mfa/verify (login step 2) and
 * /api/auth/mfa/disable (step-up: turning MFA off needs password AND a code).
 */
import crypto from 'crypto'
import * as OTPAuth from 'otpauth'
import type { Sql } from './_db.js'
import { decrypt, encrypt } from './_crypto.js'

interface RecoveryEntry { hash: string; used: boolean }

export type MfaCheck =
  | { ok: true; usedRecovery: boolean }
  | { ok: false; reason: 'not_enabled' | 'invalid_code' }

/** Verifies `code` (TOTP ±1 step, else a single-use recovery code, which is consumed). */
export async function checkMfaCode(sql: Sql, userId: string, label: string, rawCode: string): Promise<MfaCheck> {
  const code = rawCode.replace(/\s+/g, '')
  const rows = (await sql`
    SELECT secret_enc, enabled, recovery_codes_enc FROM user_mfa WHERE user_id = ${userId} LIMIT 1
  `) as Array<{ secret_enc: string; enabled: boolean; recovery_codes_enc: string | null }>
  if (rows.length === 0 || !rows[0].enabled) return { ok: false, reason: 'not_enabled' }

  if (/^\d{6,8}$/.test(code)) {
    const totp = new OTPAuth.TOTP({
      issuer: 'Nexus',
      label,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(decrypt(rows[0].secret_enc)),
    })
    if (totp.validate({ token: code, window: 1 }) !== null) {
      await sql`UPDATE user_mfa SET last_used_at = now() WHERE user_id = ${userId}`
      return { ok: true, usedRecovery: false }
    }
  }

  if (rows[0].recovery_codes_enc) {
    const list: RecoveryEntry[] = JSON.parse(decrypt(rows[0].recovery_codes_enc))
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
