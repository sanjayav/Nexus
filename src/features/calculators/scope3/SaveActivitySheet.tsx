import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { Scope3Calculator, Scope3Method, Scope3MethodResult } from '../../../calculators/scope3'
import { useFmt } from '../../../lib/fmt'
import { errorMessage } from '../../../lib/http/client'
import { ConfirmSheet, notify } from '../../../ui'
import { CalcField, CalcInput, CalcSelect, CalcTextarea } from '../../../components/factors'
import { useFacilities, useSaveActivityData } from '../queries'

type SheetErrors = { facility?: string; year?: string }

/**
 * Saves a computed Scope 3 result as one draft activity-data row, tagged
 * with the calculator and method for the audit trail.
 */
export default function SaveActivitySheet({
  open,
  onOpenChange,
  calculator,
  method,
  values,
  result,
  onSaved,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  calculator: Scope3Calculator
  method: Scope3Method
  values: Record<string, string>
  result: Scope3MethodResult
  onSaved: (id: string) => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const navigate = useNavigate()
  const facilities = useFacilities(open)
  const save = useSaveActivityData()
  const now = new Date()
  const [picked, setPicked] = useState('')
  const [year, setYear] = useState(String(now.getFullYear()))
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [notes, setNotes] = useState('')
  const [fieldErr, setFieldErr] = useState<SheetErrors>({})
  const list = facilities.data ?? []
  const monthFmt = new Intl.DateTimeFormat(f.localeFor(), { month: 'long' })
  const facilityId = picked || list[0]?.id || ''

  const confirm = async () => {
    const errs: SheetErrors = {}
    if (!facilityId) errs.facility = t('scope3.page.pickFacility')
    const y = Number(year)
    if (!Number.isInteger(y) || y < 2000 || y > 2100) errs.year = t('scope3.page.yearRange')
    setFieldErr(errs)
    if (Object.keys(errs).length) throw new Error(t('calculators.form.fixFields'))
    // The activity unit is the first declared unit; the value is the first numeric input.
    const firstUnit = method.inputs.find((i) => i.unit)?.unit ?? 'units'
    const firstNumericKey = method.inputs.find((i) => i.type === 'number')?.key
    const firstNumericValue = firstNumericKey ? Number(values[firstNumericKey] ?? 0) : 0
    // Failures surface inside the sheet (ConfirmSheet shows the thrown message).
    const created = await save.mutateAsync({
      facility_id: facilityId,
      period_year: y,
      period_month: month,
      scope: 3,
      category: `Scope 3 · Cat ${calculator.category} ${calculator.shortName}`,
      subcategory: method.name,
      activity_value: Number.isFinite(firstNumericValue) ? firstNumericValue : 0,
      activity_unit: firstUnit,
      emission_factor: result.ef_used?.co2e_per_unit ?? undefined,
      ef_source: result.ef_used?.source ?? undefined,
      co2e_tonnes: result.co2e_tonnes,
      notes: notes || undefined,
      source_calculator_id: calculator.id,
      source_method_id: method.id,
    })
    onSaved(created.id)
    notify.success(t('scope3.page.savedToast', { value: f.exact(result.co2e_tonnes, 'tCO2e') }), {
      action: {
        label: t('scope3.page.viewInIngestion'),
        onClick: () => {
          void navigate('/data/spreadsheet')
        },
      },
    })
  }

  const loading = open && facilities.isPending
  const facilityError = fieldErr.facility ?? (facilities.error ? errorMessage(facilities.error) : null)

  return (
    <ConfirmSheet
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={t('scope3.page.saveToActivity')}
      description={t('scope3.page.saveSheetBody', { value: f.exact(result.co2e_tonnes, 'tCO2e') })}
      confirmLabel={t('scope3.page.saveDraft')}
      onConfirm={confirm}
    >
      <div className="space-y-4">
        <CalcField label={t('scope3.page.facility')} required error={facilityError}>
          {(p) => (
            <CalcSelect
              {...p}
              value={facilityId}
              onChange={(e) => {
                setPicked(e.target.value)
                setFieldErr((x) => ({ ...x, facility: undefined }))
              }}
              disabled={loading}
            >
              {loading && <option value="">{t('scope3.page.loadingFacilities')}</option>}
              {!loading && list.length === 0 && <option value="">{t('scope3.page.noFacilities')}</option>}
              {list.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                  {x.code ? ` (${x.code})` : ''}
                </option>
              ))}
            </CalcSelect>
          )}
        </CalcField>
        <div className="grid grid-cols-2 gap-4">
          <CalcField label={t('scope3.page.year')} required error={fieldErr.year}>
            {(p) => (
              <CalcInput
                {...p}
                type="number"
                inputMode="numeric"
                min={2000}
                max={2100}
                value={year}
                onChange={(e) => setYear(e.target.value)}
              />
            )}
          </CalcField>
          <CalcField label={t('scope3.page.month')}>
            {(p) => (
              <CalcSelect {...p} value={month} onChange={(e) => setMonth(Number(e.target.value))}>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    {monthFmt.format(new Date(2000, m - 1, 1))}
                  </option>
                ))}
              </CalcSelect>
            )}
          </CalcField>
        </div>
        <CalcField
          label={t('scope3.page.notes')}
          hint={t('scope3.page.saveTrace', { calc: calculator.id, method: method.id })}
        >
          {({ unit: _unit, ...p }) => (
            <CalcTextarea
              {...p}
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('scope3.page.notesPlaceholder')}
            />
          )}
        </CalcField>
      </div>
    </ConfirmSheet>
  )
}
