import { useTranslation } from 'react-i18next'
import { Clock } from 'lucide-react'
import { StatusPill } from '../../ui'
import { ageTone, agePhrase, waitingPhrase } from '../../lib/waitingAge'

const COLOR = {
  neutral: 'var(--text-tertiary)',
  warning: 'var(--status-warning)',
  danger: 'var(--status-danger)',
} as const

/**
 * How long an item has waited — "5 hours" / "3 days" (or "Waiting 3 days"
 * as a pill). The time is in words; the colour (calm → amber after 2 days →
 * red after a week) only reinforces it.
 */
export default function WaitingAge({
  hours,
  variant = 'text',
}: {
  hours: number | null | undefined
  variant?: 'text' | 'pill'
}) {
  const { t } = useTranslation()
  if (hours == null) return null
  const tone = ageTone(hours)
  if (variant === 'pill') {
    return (
      <StatusPill tone={tone} size="sm">
        {waitingPhrase(t, hours)}
      </StatusPill>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums" style={{ color: COLOR[tone] }}>
      <Clock className="h-3 w-3 flex-shrink-0" aria-hidden />
      {agePhrase(t, hours)}
    </span>
  )
}
