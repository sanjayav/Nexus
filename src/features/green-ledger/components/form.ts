/** Parses a typed amount: '' → null, '1,200.5' → 1200.5, anything else → NaN. */
export function parseAmount(v: string): number | null {
  if (v.trim() === '') return null
  const n = Number(v.replace(/[,，\s]/g, ''))
  return Number.isFinite(n) ? n : NaN
}

/** A positive number (volumes, tonnes). */
export function isPositive(n: number | null): n is number {
  return n != null && !Number.isNaN(n) && n > 0
}

/** Empty, or a plausible four-digit year. */
export function isYearOrEmpty(n: number | null): boolean {
  return n == null || (!Number.isNaN(n) && Number.isInteger(n) && n >= 2000 && n <= 2100)
}

/** Trimmed text, or null when blank (the API stores absent fields as NULL). */
export function textOrNull(v: string): string | null {
  const s = v.trim()
  return s === '' ? null : s
}
