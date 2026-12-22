import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { errorMessage } from '../../../lib/http/client'
import { Button, Field, SideSheet, controlClass, notify } from '../../../ui'
import { useCreatePeriod } from './queries'

type Errors = Partial<Record<'label' | 'year' | 'end' | 'cutoff', string>>

/**
 * Create a reporting period for the active framework. Dates are optional and
 * can be set later, until the period is locked.
 */
export default function NewPeriodSheet({
  open,
  frameworkId,
  onClose,
}: {
  open: boolean
  frameworkId: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const create = useCreatePeriod()
  const thisYear = new Date().getFullYear()
  const [year, setYear] = useState(String(thisYear))
  const [label, setLabel] = useState(t('periods.drawer.defaultLabel', { year: thisYear }))
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [deadline, setDeadline] = useState('')
  const [cutoff, setCutoff] = useState('')
  const [notes, setNotes] = useState('')
  const [errors, setErrors] = useState<Errors>({})

  const reset = () => {
    setYear(String(thisYear))
    setLabel(t('periods.drawer.defaultLabel', { year: thisYear }))
    for (const set of [setStart, setEnd, setDeadline, setCutoff, setNotes]) set('')
    setErrors({})
  }

  const validate = (): Errors => {
    const e: Errors = {}
    const y = Number(year)
    if (!Number.isInteger(y) || y < 1990 || y > 2100) e.year = t('periods.drawer.errors.year')
    if (!label.trim()) e.label = t('periods.drawer.errors.label')
    if (start && end && end < start) e.end = t('periods.drawer.errors.end')
    if (cutoff && deadline && cutoff > deadline) e.cutoff = t('periods.drawer.errors.cutoff')
    return e
  }

  const submit = async (ev: FormEvent) => {
    ev.preventDefault()
    const e = validate()
    setErrors(e)
    if (Object.keys(e).length > 0) return
    const name = label.trim()
    try {
      await create.mutateAsync({
        framework_id: frameworkId,
        year: Number(year),
        label: name,
        start_date: start || null,
        end_date: end || null,
        submission_deadline: deadline || null,
        data_cutoff: cutoff || null,
        notes: notes.trim() || null,
      })
      notify.success(t('periods.toast.created', { label: name }))
      reset()
      onClose()
    } catch (err) {
      notify.error(t('periods.alerts.createFailed', { message: errorMessage(err) }))
    }
  }

  const busy = create.isPending
  const date = (value: string, set: (v: string) => void, extra: { min?: string; max?: string } = {}) => (
    <input type="date" value={value} onChange={(e) => set(e.target.value)} className={controlClass()} {...extra} />
  )

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      busy={busy}
      title={t('periods.drawer.title')}
      description={t('periods.drawer.subtitle')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="new-period-form" loading={busy} disabled={busy}>
            {busy ? t('periods.drawer.creating') : t('periods.drawer.create')}
          </Button>
        </>
      }
    >
      <form id="new-period-form" noValidate onSubmit={(e) => void submit(e)} className="space-y-5">
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-3">
          <Field label={t('periods.drawer.year')} error={errors.year} required>
            <input
              type="number"
              inputMode="numeric"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className={`${controlClass({ invalid: Boolean(errors.year) })} tabular-nums`}
            />
          </Field>
          <Field label={t('periods.drawer.label')} error={errors.label} required>
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className={controlClass({ invalid: Boolean(errors.label) })}
            />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t('periods.card.start')}>{date(start, setStart)}</Field>
          <Field label={t('periods.card.end')} error={errors.end}>
            {date(end, setEnd, { min: start || undefined })}
          </Field>
        </div>
        <Field label={t('periods.drawer.cutoff')} hint={t('periods.drawer.cutoffHint')} error={errors.cutoff}>
          {date(cutoff, setCutoff, { max: deadline || undefined })}
        </Field>
        <Field label={t('periods.drawer.deadline')}>{date(deadline, setDeadline)}</Field>
        <Field label={t('periods.drawer.notes')}>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            className={`${controlClass().replace(/\bh-\d+\b/g, '')} min-h-[88px] resize-y py-2`}
          />
        </Field>
      </form>
    </SideSheet>
  )
}
