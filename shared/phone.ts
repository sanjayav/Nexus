/**
 * Mobile numbers for phone + SMS-code sign-in (mainland China, Hong Kong,
 * Macau). Shared by the login form and api/auth/otp.ts so both accept exactly
 * the same numbers.
 *
 *   +86   mainland mobile: 11 digits, 1[3-9]xxxxxxxxx
 *   +852  Hong Kong mobile: 8 digits starting 4–9
 *   +853  Macau mobile: 8 digits starting 6
 */
export const PHONE_COUNTRY_CODES = ['+86', '+852', '+853'] as const
export type PhoneCountryCode = (typeof PHONE_COUNTRY_CODES)[number]

const NATIONAL: Record<PhoneCountryCode, RegExp> = {
  '+86': /^1[3-9]\d{9}$/,
  '+852': /^[4-9]\d{7}$/,
  '+853': /^6\d{7}$/,
}

/** Digits only (users type spaces and dashes). */
export function phoneDigits(input: string): string {
  return input.replace(/\D/g, '')
}

export function isValidNationalNumber(countryCode: PhoneCountryCode, national: string): boolean {
  return NATIONAL[countryCode].test(phoneDigits(national))
}

/** E.164 (`+8613800000000`) or null when the number is not a valid mobile for that code. */
export function toE164(countryCode: PhoneCountryCode, national: string): string | null {
  const digits = phoneDigits(national)
  return NATIONAL[countryCode].test(digits) ? `${countryCode}${digits}` : null
}

/** Display grouping: 138 0000 0000 (CN), 5123 4567 (HK / Macau). */
export function formatNational(countryCode: PhoneCountryCode, national: string): string {
  const d = phoneDigits(national)
  if (countryCode === '+86') return [d.slice(0, 3), d.slice(3, 7), d.slice(7, 11)].filter(Boolean).join(' ')
  return [d.slice(0, 4), d.slice(4, 8)].filter(Boolean).join(' ')
}

/** Masked for "code sent to …" messages: +86 138 **** 0000. */
export function maskE164(e164: string): string {
  const cc = PHONE_COUNTRY_CODES.find((c) => e164.startsWith(c))
  if (!cc) return e164
  const d = e164.slice(cc.length)
  if (cc === '+86') return `${cc} ${d.slice(0, 3)} **** ${d.slice(7)}`
  return `${cc} **** ${d.slice(4)}`
}

/** Timing rules, shared so the UI countdown matches the server. */
export const OTP_RULES = {
  resendSeconds: 60,
  ttlSeconds: 300,
  maxAttempts: 5,
  codeLength: 6,
} as const
