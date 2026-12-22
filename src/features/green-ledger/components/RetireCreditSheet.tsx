import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Banner, Button, Field, SideSheet, controlClass, notify } from '../../../ui'
import { errorMessage } from '../../../lib/http/client'
import { useFmt } from '../../../lib/fmt'
import type { CarbonCredit } from '../api'
import { useSaveCredit } from '../queries'
import { textOrNull } from './form'

const FORM_ID = 'retire-credit-form'

/** Marks a held batch as retired: the date it left the registry and what it was retired for. */
export default function RetireCreditSheet({
  year,
  row,
  onClose,
}: {
  year: number
  row: CarbonCredit
  onClose: () => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const save = useSaveCredit(year)
  const today = new Date().toISOString().slice(0, 10)
  const [retiredOn, setRetiredOn] = useState(today)
  const [purpose, setPurpose] = useState(row.purpose ?? '')
  const [tried, setTried] = useState(false)
  const dateError = retiredOn ? null : t('greenLedger.retire.dateRequired')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (dateError) return
    try {
      await save.mutateAsync({
        id: row.id,
        input: { retired: true, retired_on: retiredOn, purpose: textOrNull(purpose) },
      })
      notify.success(t('greenLedger.retire.done', { amount: f.number(row.tco2e, { maxFraction: 1 }) }))
      onClose()
    } catch {
      // Shown in the sheet via save.error.
    }
  }

  return (
    <SideSheet
      open
      onClose={onClose}
      busy={save.isPending}
      title={t('greenLedger.retire.title')}
      description={t('greenLedger.retire.description')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('greenLedger.form.cancel')}
          </Button>
          <Button type="submit" form={FORM_ID} loading={save.isPending}>
            {t('greenLedger.retire.confirm')}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={(e) => void submit(e)} noValidate className="space-y-5">
        {save.error && (
          <Banner tone="danger" title={t('greenLedger.form.saveFailed')}>
            {errorMessage(save.error)}
          </Banner>
        )}
        <dl className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-lg)] border border-[var(--border-subtle)] text-small">
          <Summary label={t('greenLedger.cols.project')} value={row.project_name ?? '—'} />
          <Summary label={t('greenLedger.form.registryId')} value={row.registry_id ?? '—'} mono />
          <Summary label={t('greenLedger.cols.standard')} value={t(`greenLedger.standards.${row.standard}`)} />
          <Summary label={t('greenLedger.cols.vintage')} value={row.vintage != null ? String(row.vintage) : '—'} />
          <Summary label={t('greenLedger.cols.tco2e')} value={f.number(row.tco2e, { maxFraction: 1 })} strong />
        </dl>
        <Field label={t('greenLedger.form.retiredOn')} error={tried ? dateError : null} required>
          <input
            type="date"
            max={today}
            className={`${controlClass({ invalid: tried && !!dateError })} sm:w-56`}
            value={retiredOn}
            onChange={(e) => setRetiredOn(e.target.value)}
          />
        </Field>
        <Field label={t('greenLedger.form.purpose')} hint={t('greenLedger.retire.purposeHint')}>
          <input
            className={controlClass()}
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            placeholder={t('greenLedger.form.purposePlaceholder')}
          />
        </Field>
      </form>
    </SideSheet>
  )
}

function Summary({
  label,
  value,
  mono = false,
  strong = false,
}: {
  label: string
  value: string
  mono?: boolean
  strong?: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 py-2.5">
      <dt className="text-[var(--text-secondary)]">{label}</dt>
      <dd
        className={`truncate text-right text-[var(--text-primary)] ${mono ? 'font-mono text-caption' : ''} ${strong ? 'font-semibold tabular-nums' : ''}`}
      >
        {value}
      </dd>
    </div>
  )
}
