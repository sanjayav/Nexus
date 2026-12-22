import { useTranslation } from 'react-i18next'
import type { PcafInput } from '../../../calculators/pcaf'
import { CalcField, CalcInput, CalcSelect } from '../../../components/factors'

/** One declared PCAF input: checkbox, select or number/text with its unit. */
export default function AssetField({
  field,
  assetClass,
  value,
  error,
  onChange,
}: {
  field: PcafInput
  assetClass: string
  value: string | boolean | undefined
  error?: string
  onChange: (v: string | boolean) => void
}) {
  const { t } = useTranslation()
  const base = `pcaf.assetClasses.${assetClass}.inputs.${field.key}`
  const label = t(`${base}.label`, { defaultValue: field.label })
  const help = field.help ? t(`${base}.help`, { defaultValue: field.help }) : null

  if (field.type === 'boolean') {
    return (
      <div className="sm:col-span-2">
        <label className="inline-flex items-start gap-2.5 min-h-[40px] cursor-pointer">
          <input
            type="checkbox"
            checked={typeof value === 'boolean' ? value : false}
            onChange={(e) => onChange(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded-[4px] accent-[var(--color-brand)]"
          />
          <span>
            <span className="block text-small font-medium text-[var(--text-primary)]">{label}</span>
            {help && <span className="block text-caption text-[var(--text-tertiary)] mt-0.5">{help}</span>}
          </span>
        </label>
      </div>
    )
  }

  const text = typeof value === 'string' ? value : ''
  return (
    <CalcField label={label} unit={field.unit} required={field.required} hint={help} error={error}>
      {(p) =>
        field.type === 'select' ? (
          <CalcSelect {...p} value={text} onChange={(e) => onChange(e.target.value)}>
            <option value="">{t('pcaf.calculator.choose')}</option>
            {(field.options ?? []).map((o) => (
              <option key={o} value={o}>
                {t(`pcaf.options.${field.key}.${o}`, { defaultValue: o })}
              </option>
            ))}
          </CalcSelect>
        ) : (
          <CalcInput
            {...p}
            type={field.type === 'number' ? 'number' : 'text'}
            inputMode={field.type === 'number' ? 'decimal' : undefined}
            min={field.type === 'number' ? 0 : undefined}
            step="any"
            value={text}
            onChange={(e) => onChange(e.target.value)}
          />
        )
      }
    </CalcField>
  )
}
