import type { TFunction } from 'i18next'
import type { Scope3Method } from '../../../calculators/scope3'

export type FieldErrors = Record<string, string>

/** "Cat 1 Purchased Goods" → "Purchased Goods" (the number is shown separately). */
export const bareName = (s: string) => s.replace(/^(Cat|类别)\s*\d+\s*/i, '')

/** Categories whose maths uses the grid electricity factor (T&D losses). */
export const GRID_CATEGORIES = new Set([3])

/** The value an input shows: what the user typed, else the method's default. */
export function inputValue(values: Record<string, string>, key: string, fallback: string | number | undefined): string {
  return values[key] ?? (fallback !== undefined ? String(fallback) : '')
}

/** Required + numeric checks for a method's declared inputs. */
export function validateInputs(
  method: Scope3Method | undefined,
  values: Record<string, string>,
  t: TFunction,
): FieldErrors {
  const errs: FieldErrors = {}
  if (!method) return errs
  for (const inp of method.inputs) {
    const raw = inputValue(values, inp.key, inp.default).trim()
    if (inp.required && raw === '') {
      errs[inp.key] = inp.type === 'select' ? t('calculators.form.chooseOption') : t('calculators.form.requiredError')
      continue
    }
    if (inp.type === 'number' && raw !== '') {
      const n = Number(raw)
      if (!Number.isFinite(n)) errs[inp.key] = t('calculators.form.number')
      else if (n < 0) errs[inp.key] = t('calculators.form.positive')
    }
  }
  return errs
}

/** The values a method actually computes with (typed values over defaults). */
export function resolvedValues(method: Scope3Method, values: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const inp of method.inputs) {
    const v = inputValue(values, inp.key, inp.default)
    if (v !== '') out[inp.key] = v
  }
  return { ...values, ...out }
}

export function withoutKey(errors: FieldErrors, key: string): FieldErrors {
  if (!(key in errors)) return errors
  return Object.fromEntries(Object.entries(errors).filter(([k]) => k !== key))
}
