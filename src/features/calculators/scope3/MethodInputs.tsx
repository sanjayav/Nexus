import { useTranslation } from 'react-i18next'
import type { Scope3Method } from '../../../calculators/scope3'
import { localizeUnit, scope3OptionLabel } from '../../../calculators/labels'
import { CalcField, CalcInput, CalcSelect } from '../../../components/factors'
import { inputValue, type FieldErrors } from './form'

/** The declared inputs of one Scope 3 method, two columns on wide screens. */
export default function MethodInputs({
  method,
  values,
  errors,
  onChange,
  onSubmit,
}: {
  method: Scope3Method
  values: Record<string, string>
  errors: FieldErrors
  onChange: (key: string, value: string) => void
  /** Enter in a text/number field runs the calculation. */
  onSubmit: () => void
}) {
  const { t } = useTranslation()

  return (
    <div className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
      {method.inputs.map((inp) => {
        const v = inputValue(values, inp.key, inp.default)
        const unit = inp.unit ? localizeUnit(t, inp.unit) : undefined
        return (
          <CalcField
            key={inp.key}
            label={inp.label}
            unit={unit}
            required={inp.required}
            hint={inp.hint}
            error={errors[inp.key]}
          >
            {(p) =>
              inp.type === 'select' ? (
                <CalcSelect {...p} value={v} onChange={(e) => onChange(inp.key, e.target.value)}>
                  <option value="">{t('scope3.page.selectPlaceholder')}</option>
                  {(inp.options ?? []).map((o) => (
                    <option key={o} value={o}>
                      {scope3OptionLabel(t, o)}
                    </option>
                  ))}
                </CalcSelect>
              ) : (
                <CalcInput
                  {...p}
                  type={inp.type === 'number' ? 'number' : 'text'}
                  inputMode={inp.type === 'number' ? 'decimal' : undefined}
                  min={inp.type === 'number' ? 0 : undefined}
                  step="any"
                  value={v}
                  onChange={(e) => onChange(inp.key, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      onSubmit()
                    }
                  }}
                />
              )
            }
          </CalcField>
        )
      })}
    </div>
  )
}
