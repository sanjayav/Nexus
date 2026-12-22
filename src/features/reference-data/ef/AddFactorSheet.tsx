import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmSheet, Field, Input, SegmentedControl, notify } from '../../../ui'
import { useCreateFactor } from '../queries'
import { blankForm, validateFactor, type FactorErrors, type FactorForm, type FactorScope } from './factorForm'

/** Add a factor to the library. It joins its activity group and the server re-ranks the preferred row. */
export default function AddFactorSheet({
  open,
  onOpenChange,
  defaultRegion,
  defaultSource,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultRegion: string
  defaultSource: string
}) {
  const { t } = useTranslation()
  const create = useCreateFactor()
  const [form, setForm] = useState<FactorForm>(() => blankForm(defaultRegion, defaultSource))
  const [errors, setErrors] = useState<FactorErrors>({})

  useEffect(() => {
    if (open) {
      setForm(blankForm(defaultRegion, defaultSource))
      setErrors({})
    }
  }, [open, defaultRegion, defaultSource])

  const set = (k: keyof FactorForm, v: string) => {
    setForm((prev) => ({ ...prev, [k]: v }))
    if (errors[k]) setErrors(({ [k]: _drop, ...rest }) => rest)
  }

  const submit = async () => {
    const errs = validateFactor(form, {
      required: t('efLibrary.form.required'),
      positive: t('efLibrary.form.positive'),
    })
    setErrors(errs)
    if (Object.keys(errs).length) throw new Error(t('efLibrary.form.fixFields'))
    await create.mutateAsync({
      scope: Number(form.scope) as 1 | 2 | 3,
      category: form.category.trim().toLowerCase().replace(/\s+/g, '_'),
      fuel_or_activity: form.fuel_or_activity.trim(),
      unit: form.unit.trim(),
      co2e_per_unit: Number(form.co2e_per_unit),
      source: form.source.trim(),
      source_version: form.source_version.trim() || null,
      region: form.region.trim().toUpperCase() || 'GLOBAL',
      valid_from: form.valid_from,
    })
    notify.success(t('efLibrary.toast.added'))
  }

  const text = (k: keyof FactorForm, placeholder?: string, extra?: Record<string, string>) => (
    <Input value={form[k]} onChange={(e) => set(k, e.target.value)} placeholder={placeholder} {...extra} />
  )

  return (
    <ConfirmSheet
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={t('efLibrary.modal.title')}
      description={t('efLibrary.modal.description')}
      confirmLabel={t('efLibrary.modal.submit')}
      onConfirm={submit}
    >
      <div className="space-y-5">
        <Field label={t('efLibrary.modal.factorName')} required error={errors.fuel_or_activity}>
          {text('fuel_or_activity', t('efLibrary.modal.factorNamePlaceholder'))}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t('efLibrary.modal.category')} required error={errors.category}>
            {text('category', t('efLibrary.modal.categoryPlaceholder'))}
          </Field>
          <Field label={t('efLibrary.modal.scope')}>
            <SegmentedControl<FactorScope>
              fullWidth
              aria-label={t('efLibrary.modal.scope')}
              value={form.scope}
              onChange={(v) => set('scope', v)}
              options={(['1', '2', '3'] as const).map((s) => ({ value: s, label: t(`efLibrary.scope.${s}`) }))}
            />
          </Field>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label={t('efLibrary.modal.value')}
            required
            error={errors.co2e_per_unit}
            hint={t('efLibrary.form.valueHint')}
          >
            {text('co2e_per_unit', '0.5306', { inputMode: 'decimal' })}
          </Field>
          <Field label={t('efLibrary.modal.unit')} required error={errors.unit}>
            {text('unit', t('efLibrary.modal.unitPlaceholder'))}
          </Field>
        </div>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label={t('efLibrary.modal.source')} required error={errors.source}>
            {text('source', 'MEE')}
          </Field>
          <Field label={t('efLibrary.modal.version')}>{text('source_version', '2023')}</Field>
          <Field label={t('efLibrary.modal.region')} hint={t('efLibrary.modal.regionHint')}>
            {text('region', 'CN-EAST')}
          </Field>
        </div>
        <Field label={t('efLibrary.modal.validFrom')} required error={errors.valid_from} className="sm:w-1/2">
          <Input type="date" value={form.valid_from} onChange={(e) => set('valid_from', e.target.value)} />
        </Field>
      </div>
    </ConfirmSheet>
  )
}
