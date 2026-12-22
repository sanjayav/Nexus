import { useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { Banner, Button, Field, Select, SideSheet, Textarea, controlClass, notify } from '../../../ui'
import { collapseMotion } from '../../../ui/motion'
import { Switch } from '../../../components/settings/primitives'
import { errorMessage } from '../../../lib/http/client'
import type { CarbonCredit, CarbonCreditStandard } from '../api'
import { useSaveCredit } from '../queries'
import { isPositive, isYearOrEmpty, parseAmount, textOrNull } from './form'

const STANDARDS: CarbonCreditStandard[] = ['CCER', 'CEA', 'VCS', 'GS', 'CDM', 'other']
const FORM_ID = 'carbon-credit-form'

interface Props {
  year: number
  row: CarbonCredit | null
  onClose: () => void
}

/** Register or edit one batch of credits from a single project and vintage. */
export default function CreditSheet({ year, row, onClose }: Props) {
  const { t } = useTranslation()
  const save = useSaveCredit(year)
  const [v, setV] = useState({
    standard: row?.standard ?? 'CCER',
    tco2e: row ? String(row.tco2e) : '',
    vintage: row?.vintage != null ? String(row.vintage) : '',
    registry_id: row?.registry_id ?? '',
    project_name: row?.project_name ?? '',
    project_type: row?.project_type ?? '',
    retired: row?.retired ?? true,
    retired_on: row?.retired_on?.slice(0, 10) ?? '',
    reporting_year: row?.reporting_year != null ? String(row.reporting_year) : String(year),
    purpose: row?.purpose ?? '',
    notes: row?.notes ?? '',
  })
  const [tried, setTried] = useState(false)
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => setV((s) => ({ ...s, [k]: val }))

  const amount = parseAmount(v.tco2e)
  const vintage = parseAmount(v.vintage)
  const reportingYear = parseAmount(v.reporting_year)
  const errors = {
    tco2e: isPositive(amount) ? null : t('greenLedger.form.tco2eInvalid'),
    vintage: isYearOrEmpty(vintage) ? null : t('greenLedger.form.yearInvalid'),
    reportingYear: isYearOrEmpty(reportingYear) ? null : t('greenLedger.form.yearInvalid'),
  }
  const show = (e: string | null) => (tried ? e : null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (errors.tco2e || errors.vintage || errors.reportingYear || !isPositive(amount)) return
    try {
      await save.mutateAsync({
        id: row?.id ?? null,
        input: {
          standard: v.standard,
          tco2e: amount,
          vintage,
          registry_id: textOrNull(v.registry_id),
          project_name: textOrNull(v.project_name),
          project_type: textOrNull(v.project_type),
          retired: v.retired,
          retired_on: v.retired && v.retired_on ? v.retired_on : null,
          reporting_year: reportingYear,
          purpose: textOrNull(v.purpose),
          notes: textOrNull(v.notes),
        },
      })
      notify.success(row ? t('greenLedger.toast.creditUpdated') : t('greenLedger.toast.creditAdded'))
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
      width={520}
      title={row ? t('greenLedger.form.creditEditTitle') : t('greenLedger.form.creditTitle')}
      description={t('greenLedger.form.creditDescription')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('greenLedger.form.cancel')}
          </Button>
          <Button type="submit" form={FORM_ID} loading={save.isPending}>
            {row ? t('greenLedger.form.save') : t('greenLedger.addCredit')}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={(e) => void submit(e)} noValidate className="grid gap-5 sm:grid-cols-2">
        {save.error && (
          <Banner tone="danger" className="sm:col-span-2" title={t('greenLedger.form.saveFailed')}>
            {errorMessage(save.error)}
          </Banner>
        )}
        <Field label={t('greenLedger.form.standard')} required>
          <Select
            value={v.standard}
            onChange={(e) => set('standard', e.target.value as CarbonCreditStandard)}
            options={STANDARDS.map((s) => ({ value: s, label: t(`greenLedger.standards.${s}`) }))}
          />
        </Field>
        <Field label={t('greenLedger.form.tco2e')} error={show(errors.tco2e)} required>
          <input
            className={`${controlClass({ invalid: !!show(errors.tco2e) })} font-mono tabular-nums`}
            inputMode="decimal"
            value={v.tco2e}
            onChange={(e) => set('tco2e', e.target.value)}
            placeholder="1000"
          />
        </Field>
        <Field label={t('greenLedger.form.project')} className="sm:col-span-2">
          <input
            className={controlClass()}
            value={v.project_name}
            onChange={(e) => set('project_name', e.target.value)}
            placeholder={t('greenLedger.form.projectPlaceholder')}
          />
        </Field>
        <Field label={t('greenLedger.form.registryId')}>
          <input
            className={`${controlClass()} font-mono`}
            value={v.registry_id}
            onChange={(e) => set('registry_id', e.target.value)}
            placeholder="CCER-…"
          />
        </Field>
        <Field label={t('greenLedger.form.projectType')}>
          <input
            className={controlClass()}
            value={v.project_type}
            onChange={(e) => set('project_type', e.target.value)}
            placeholder={t('greenLedger.form.projectTypePlaceholder')}
          />
        </Field>
        <Field label={t('greenLedger.form.vintage')} error={show(errors.vintage)}>
          <input
            className={`${controlClass({ invalid: !!show(errors.vintage) })} font-mono tabular-nums`}
            inputMode="numeric"
            value={v.vintage}
            onChange={(e) => set('vintage', e.target.value)}
            placeholder="2024"
          />
        </Field>
        <Field label={t('greenLedger.form.reportingYear')} error={show(errors.reportingYear)}>
          <input
            className={`${controlClass({ invalid: !!show(errors.reportingYear) })} font-mono tabular-nums`}
            inputMode="numeric"
            value={v.reporting_year}
            onChange={(e) => set('reporting_year', e.target.value)}
          />
        </Field>
        <div className="flex items-center justify-between gap-4 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] px-4 py-3 sm:col-span-2">
          <label htmlFor="credit-retired" className="min-w-0">
            <span className="block text-small font-medium text-[var(--text-primary)]">
              {t('greenLedger.form.retired')}
            </span>
            <span className="block text-caption text-[var(--text-tertiary)]">{t('greenLedger.form.retiredHint')}</span>
          </label>
          <Switch id="credit-retired" checked={v.retired} onChange={(x) => set('retired', x)} />
        </div>
        <AnimatePresence initial={false}>
          {v.retired && (
            <motion.div key="retired-on" className="sm:col-span-2" {...collapseMotion}>
              <Field label={t('greenLedger.form.retiredOn')}>
                <input
                  type="date"
                  className={`${controlClass()} sm:w-56`}
                  value={v.retired_on}
                  onChange={(e) => set('retired_on', e.target.value)}
                />
              </Field>
            </motion.div>
          )}
        </AnimatePresence>
        <Field label={t('greenLedger.form.purpose')} className="sm:col-span-2">
          <input
            className={controlClass()}
            value={v.purpose}
            onChange={(e) => set('purpose', e.target.value)}
            placeholder={t('greenLedger.form.purposePlaceholder')}
          />
        </Field>
        <div className="sm:col-span-2">
          <Textarea
            label={t('greenLedger.form.notes')}
            rows={3}
            value={v.notes}
            onChange={(e) => set('notes', e.target.value)}
          />
        </div>
      </form>
    </SideSheet>
  )
}
