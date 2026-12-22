import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Input, SegmentedControl } from '../../../ui'
import type { PaidPlan } from '../api'

/**
 * Convert an organisation to the full platform: the internal tier
 * (operator-only — clients never see tiers) and an optional seat limit
 * (empty = unlimited). Used from a request and from a tenant without one.
 */
export default function ConvertForm({
  initialSeats,
  busy,
  onConvert,
  submitLabel,
}: {
  initialSeats?: number | null
  busy: boolean
  onConvert: (v: { plan: PaidPlan; seats: number | null }) => void
  submitLabel: string
}) {
  const { t } = useTranslation()
  const [plan, setPlan] = useState<PaidPlan>('standard')
  const [seats, setSeats] = useState(initialSeats ? String(initialSeats) : '')
  const seatsNum = seats.trim() ? Number(seats) : null
  const seatsInvalid = seatsNum !== null && (!Number.isInteger(seatsNum) || seatsNum < 1 || seatsNum > 100_000)
  return (
    <div className="space-y-3" data-testid="convert-form">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <p className="mb-1.5 text-small font-medium text-[var(--text-primary)]">{t('console.convert.tier')}</p>
          <SegmentedControl<PaidPlan>
            size="sm"
            value={plan}
            onChange={setPlan}
            aria-label={t('console.convert.tier')}
            options={[
              { value: 'standard', label: t('console.plans.standard') },
              { value: 'enterprise', label: t('console.plans.enterprise') },
            ]}
          />
        </div>
        <div className="w-[160px]">
          <Input
            size="sm"
            label={t('console.convert.seats')}
            inputMode="numeric"
            value={seats}
            onChange={(e) => setSeats(e.target.value.replace(/[^\d]/g, ''))}
            error={seatsInvalid ? t('console.provision.seatsInvalid') : undefined}
            placeholder={t('console.convert.unlimited')}
            data-testid="convert-seats"
          />
        </div>
      </div>
      <p className="text-caption text-[var(--text-tertiary)]">{t('console.convert.note')}</p>
      <Button
        size="sm"
        loading={busy}
        disabled={seatsInvalid}
        onClick={() => onConvert({ plan, seats: seatsNum })}
        data-testid="convert-submit"
      >
        {submitLabel}
      </Button>
    </div>
  )
}
