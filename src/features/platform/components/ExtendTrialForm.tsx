import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Input, Select } from '../../../ui'
import { TRIAL_EXTENSION_MAX_DAYS } from '../../../../shared/subscription'

const PRESETS = [7, 14, 30, 60, 90] as const

/** Add days to a trial (from today if it has already ended), with a reason for the audit trail. */
export default function ExtendTrialForm({
  busy,
  onExtend,
}: {
  busy: boolean
  onExtend: (v: { days: number; reason: string }) => void
}) {
  const { t } = useTranslation()
  const [days, setDays] = useState('14')
  const [reason, setReason] = useState('')
  const n = Number(days)
  return (
    <div className="grid gap-3 sm:grid-cols-[140px_minmax(0,1fr)_auto] sm:items-end" data-testid="extend-trial-form">
      <Select
        size="sm"
        label={t('console.extend.days')}
        value={days}
        onChange={(e) => setDays(e.target.value)}
        options={PRESETS.filter((d) => d <= TRIAL_EXTENSION_MAX_DAYS).map((d) => ({
          value: String(d),
          label: t('console.extend.daysOption', { count: d }),
        }))}
      />
      <Input
        size="sm"
        label={t('console.extend.reason')}
        value={reason}
        maxLength={500}
        onChange={(e) => setReason(e.target.value)}
        placeholder={t('console.extend.reasonPlaceholder')}
      />
      <Button
        size="sm"
        variant="secondary"
        loading={busy}
        disabled={!Number.isInteger(n) || n < 1}
        onClick={() => onExtend({ days: n, reason: reason.trim() })}
        data-testid="extend-trial-submit"
      >
        {t('console.extend.submit')}
      </Button>
    </div>
  )
}
