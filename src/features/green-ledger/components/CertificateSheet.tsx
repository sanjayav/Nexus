import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Banner, Button, Field, Select, SideSheet, Textarea, controlClass, notify } from '../../../ui'
import { errorMessage } from '../../../lib/http/client'
import type { GreenCertificate, GreenInstrumentType } from '../api'
import { useSaveCertificate } from '../queries'
import { isPositive, parseAmount, textOrNull } from './form'

const INSTRUMENTS: GreenInstrumentType[] = ['gec', 'green_power_trade', 'irec', 'ppa', 'other']
const ENERGY_SOURCES = ['wind', 'solar', 'hydro', 'biomass', 'nuclear', 'other'] as const
const FORM_ID = 'green-cert-form'

interface Props {
  year: number
  /** The row being edited, or null to register a new certificate. */
  row: GreenCertificate | null
  onClose: () => void
}

/** Register or edit one certificate / contract for the period it covers. */
export default function CertificateSheet({ year, row, onClose }: Props) {
  const { t } = useTranslation()
  const save = useSaveCertificate(year)
  const [v, setV] = useState({
    instrument_type: row?.instrument_type ?? 'gec',
    mwh: row ? String(row.mwh) : '',
    period_start: row?.period_start.slice(0, 10) ?? `${year}-01-01`,
    period_end: row?.period_end.slice(0, 10) ?? `${year}-12-31`,
    certificate_id: row?.certificate_id ?? '',
    supplier: row?.supplier ?? '',
    energy_source: row?.energy_source ?? '',
    province: row?.province ?? '',
    notes: row?.notes ?? '',
  })
  const [tried, setTried] = useState(false)
  const set = (k: keyof typeof v, val: string) => setV((s) => ({ ...s, [k]: val }))

  const mwh = parseAmount(v.mwh)
  const errors = {
    mwh: isPositive(mwh) ? null : t('greenLedger.form.mwhInvalid'),
    period:
      v.period_start && v.period_end && v.period_end >= v.period_start ? null : t('greenLedger.form.periodInvalid'),
  }
  const show = (e: string | null) => (tried ? e : null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (errors.mwh || errors.period || !isPositive(mwh)) return
    try {
      await save.mutateAsync({
        id: row?.id ?? null,
        input: {
          instrument_type: v.instrument_type,
          mwh,
          period_start: v.period_start,
          period_end: v.period_end,
          certificate_id: textOrNull(v.certificate_id),
          supplier: textOrNull(v.supplier),
          energy_source: v.energy_source || null,
          province: textOrNull(v.province),
          notes: textOrNull(v.notes),
        },
      })
      notify.success(row ? t('greenLedger.toast.certUpdated') : t('greenLedger.toast.certAdded'))
      onClose()
    } catch {
      // The error is shown in the sheet (save.error) so the form stays filled in.
    }
  }

  return (
    <SideSheet
      open
      onClose={onClose}
      busy={save.isPending}
      width={520}
      title={row ? t('greenLedger.form.certEditTitle') : t('greenLedger.form.certTitle')}
      description={t('greenLedger.form.certDescription')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('greenLedger.form.cancel')}
          </Button>
          <Button type="submit" form={FORM_ID} loading={save.isPending}>
            {row ? t('greenLedger.form.save') : t('greenLedger.addCert')}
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
        <Field label={t('greenLedger.form.instrument')} className="sm:col-span-2" required>
          <Select
            value={v.instrument_type}
            onChange={(e) => set('instrument_type', e.target.value)}
            options={INSTRUMENTS.map((i) => ({ value: i, label: t(`greenLedger.instruments.${i}`) }))}
          />
        </Field>
        <Field label={t('greenLedger.form.mwh')} error={show(errors.mwh)} required>
          <input
            className={`${controlClass({ invalid: !!show(errors.mwh) })} font-mono tabular-nums`}
            inputMode="decimal"
            value={v.mwh}
            onChange={(e) => set('mwh', e.target.value)}
            placeholder="1000"
          />
        </Field>
        <Field label={t('greenLedger.form.certificateId')}>
          <input
            className={`${controlClass()} font-mono`}
            value={v.certificate_id}
            onChange={(e) => set('certificate_id', e.target.value)}
            placeholder="GEC-2026-…"
          />
        </Field>
        <Field label={t('greenLedger.form.periodStart')} error={show(errors.period)} required>
          <input
            type="date"
            className={controlClass({ invalid: !!show(errors.period) })}
            value={v.period_start}
            onChange={(e) => set('period_start', e.target.value)}
          />
        </Field>
        <Field label={t('greenLedger.form.periodEnd')} required>
          <input
            type="date"
            className={controlClass({ invalid: !!show(errors.period) })}
            value={v.period_end}
            onChange={(e) => set('period_end', e.target.value)}
          />
        </Field>
        <Field label={t('greenLedger.form.source')}>
          <Select
            value={v.energy_source}
            onChange={(e) => set('energy_source', e.target.value)}
            options={[
              { value: '', label: t('greenLedger.form.notSpecified') },
              ...ENERGY_SOURCES.map((s) => ({ value: s, label: t(`greenLedger.sources.${s}`) })),
            ]}
          />
        </Field>
        <Field label={t('greenLedger.form.province')}>
          <input
            className={controlClass()}
            value={v.province}
            onChange={(e) => set('province', e.target.value)}
            placeholder={t('greenLedger.form.provincePlaceholder')}
          />
        </Field>
        <Field label={t('greenLedger.form.supplier')} className="sm:col-span-2">
          <input
            className={controlClass()}
            value={v.supplier}
            onChange={(e) => set('supplier', e.target.value)}
            placeholder={t('greenLedger.form.supplierPlaceholder')}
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
