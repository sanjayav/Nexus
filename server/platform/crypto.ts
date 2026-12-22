import crypto from 'node:crypto'

/**
 * AES-256-GCM encryption for secrets at rest: TOTP secrets and recovery codes,
 * connector credentials, notification webhook URLs.
 *
 * Key: SHA-256 of MFA_ENC_KEY (≥ 32 chars). In production MFA_ENC_KEY is
 * REQUIRED and independent of JWT_SECRET (rotating the session secret must not
 * make stored secrets unreadable); a missing key fails with
 * EncryptionKeyMissingError. Outside production JWT_SECRET is accepted as a
 * fallback so a fresh local stack works.
 *
 * Cut-over note: deployments that never set MFA_ENC_KEY encrypted with
 * JWT_SECRET. Set MFA_ENC_KEY to that JWT_SECRET value before deploying (then
 * rotate JWT_SECRET freely).
 *
 * Output: base64(iv[12] ‖ tag[16] ‖ ciphertext).
 */
export class EncryptionKeyMissingError extends Error {
  constructor(production: boolean) {
    super(
      production
        ? 'MFA_ENC_KEY must be set (≥ 32 chars) in production; it encrypts TOTP secrets, connector credentials and webhook URLs. Generate one with: openssl rand -hex 32'
        : 'MFA_ENC_KEY (or, outside production, JWT_SECRET) must be ≥ 32 chars',
    )
    this.name = 'EncryptionKeyMissingError'
  }
}

type Env = Record<string, string | undefined>

/** The raw key material, or throws. Exported for the configuration check in /api/health and tests. */
export function encryptionKeySource(env: Env = process.env): string {
  const production = env.NODE_ENV === 'production'
  const raw = production ? env.MFA_ENC_KEY : (env.MFA_ENC_KEY ?? env.JWT_SECRET)
  if (!raw || raw.length < 32) throw new EncryptionKeyMissingError(production)
  return raw
}

function getKey(): Buffer {
  return crypto.createHash('sha256').update(encryptionKeySource()).digest()
}

export function encrypt(plaintext: string): string {
  const key = getKey()
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([iv, tag, ct]).toString('base64')
}

export function decrypt(b64: string): string {
  const key = getKey()
  const buf = Buffer.from(b64, 'base64')
  const iv = buf.subarray(0, 12)
  const tag = buf.subarray(12, 28)
  const ct = buf.subarray(28)
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8')
}
