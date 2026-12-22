import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Plus } from 'lucide-react'
import { StatusPill, controlClass } from '../../../ui'
import { CN_SSE_PILLARS, CN_SSE_TOPICS } from '../components/cnSseTopics'
import type { Topic } from './api'
import { isMaterial, isScored } from './model'

const SCORES = [1, 2, 3, 4, 5]

/** A 1–5 score picker sized for dense tables ("—" clears the score). */
export function ScoreSelect({
  value,
  onChange,
  label,
  disabled,
}: {
  value: number | null
  onChange: (n: number | null) => void
  label: string
  disabled?: boolean
}) {
  return (
    <div className="mx-auto w-16">
      <select
        aria-label={label}
        value={value ?? ''}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
        className={`${controlClass({ size: 'sm' })} px-2 text-center tabular-nums`}
      >
        <option value="">—</option>
        {SCORES.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </div>
  )
}

/** "+ Topic" chip that adds a preset topic to the assessment. */
export function PresetChip({
  label,
  onAdd,
  disabled,
}: {
  label: string
  onAdd: () => Promise<unknown>
  disabled?: boolean
}) {
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      disabled={disabled || busy}
      onClick={() => {
        setBusy(true)
        // Failures are reported by the caller's toast; the chip just re-enables.
        void onAdd().then(
          () => setBusy(false),
          () => setBusy(false),
        )
      }}
      className="pressable inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-dashed border-[var(--border-strong)] px-3 text-caption font-medium text-[var(--text-secondary)] transition-colors duration-micro hover:border-[var(--color-brand)] hover:bg-[var(--color-brand-soft)] hover:text-[var(--color-brand)] disabled:opacity-50"
    >
      <Plus className="h-3.5 w-3.5" aria-hidden /> {label}
    </button>
  )
}

export function TopicVerdict({ tp }: { tp: Topic }) {
  const { t } = useTranslation()
  if (isMaterial(tp))
    return (
      <StatusPill tone="success" icon={<Check />}>
        {t('materiality.matrix.material')}
      </StatusPill>
    )
  if (tp.dma_status === 'not_material')
    return <StatusPill tone="neutral">{t('materiality.matrix.notMaterial')}</StatusPill>
  if (isScored(tp))
    return (
      <StatusPill tone="info" dot>
        {t('materiality.matrix.pending')}
      </StatusPill>
    )
  return <StatusPill tone="warning">{t('materiality.status.unscored')}</StatusPill>
}

export function CnSseSelect({
  value,
  onChange,
  label,
}: {
  value: string | null
  onChange: (c: string | null) => void
  label: string
}) {
  const { t } = useTranslation()
  return (
    <select
      aria-label={label}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value || null)}
      className={`${controlClass({ size: 'sm' })} max-w-[220px]`}
    >
      <option value="">{t('materiality.cnsse.unmapped')}</option>
      {CN_SSE_PILLARS.map((p) => (
        <optgroup key={p} label={t(`materiality.cnsse.pillars.${p}`)}>
          {CN_SSE_TOPICS.filter((c) => c.pillar === p).map((c) => (
            <option key={c.code} value={c.code}>
              {t(`materiality.cnsse.topics.${c.code}`)}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}
