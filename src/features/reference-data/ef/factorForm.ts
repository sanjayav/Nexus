/** Draft state and validation for the add-factor sheet. */
export type FactorScope = '1' | '2' | '3'

export interface FactorForm {
  fuel_or_activity: string
  category: string
  scope: FactorScope
  co2e_per_unit: string
  unit: string
  source: string
  source_version: string
  region: string
  valid_from: string
}

export type FactorErrors = Partial<Record<keyof FactorForm, string>>

export function blankForm(region: string, source: string, today = new Date()): FactorForm {
  return {
    fuel_or_activity: '',
    category: '',
    scope: '1',
    co2e_per_unit: '',
    unit: '',
    source,
    source_version: String(today.getFullYear() - 1),
    region,
    valid_from: today.toISOString().slice(0, 10),
  }
}

/** Validates a draft factor; returns field errors (empty when valid). */
export function validateFactor(form: FactorForm, msg: { required: string; positive: string }): FactorErrors {
  const errs: FactorErrors = {}
  for (const k of ['fuel_or_activity', 'category', 'unit', 'source', 'valid_from'] as const) {
    if (!form[k].trim()) errs[k] = msg.required
  }
  const v = Number(form.co2e_per_unit)
  if (form.co2e_per_unit.trim() === '') errs.co2e_per_unit = msg.required
  else if (!Number.isFinite(v) || v <= 0) errs.co2e_per_unit = msg.positive
  return errs
}
