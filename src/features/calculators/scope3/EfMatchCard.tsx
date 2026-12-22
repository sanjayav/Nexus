import { useTranslation } from 'react-i18next'
import { CheckCircle2 } from 'lucide-react'
import type { AiEfRow } from '../../../lib/api/ai'
import { useFmt } from '../../../lib/fmt'
import { Button, StatusPill } from '../../../ui'
import { FactorSourceBadge, regionLabel } from '../../../components/factors'

/** One AI-suggested emission factor: value, publisher, region, why it matched. */
export default function EfMatchCard({
  ef,
  confidence,
  reasoning,
  badge,
  applied,
  onUse,
}: {
  ef: AiEfRow
  confidence: number
  reasoning: string
  badge: string
  applied: boolean
  onUse: () => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const tone = confidence >= 0.8 ? 'success' : confidence >= 0.5 ? 'warning' : 'danger'
  return (
    <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-caption text-[var(--text-tertiary)]">{badge}</div>
          <div className="text-small font-medium text-[var(--text-primary)] truncate">{ef.fuel_or_activity}</div>
        </div>
        <StatusPill tone={tone} size="sm" title={t('scope3.page.confidence')}>
          {f.percent(confidence, { ratio: true })}
        </StatusPill>
      </div>
      <div className="mt-1.5 flex items-center gap-2 flex-wrap text-caption text-[var(--text-secondary)]">
        <span className="tabular-nums font-medium text-[var(--text-primary)]">
          {f.exact(ef.co2e_per_unit, ef.unit)}
        </span>
        <FactorSourceBadge source={ef.source} />
        {ef.region && <span>{regionLabel(t, ef.region)}</span>}
      </div>
      <p className="mt-1.5 text-caption text-[var(--text-secondary)]">{reasoning}</p>
      <div className="mt-2.5 flex justify-end">
        {applied ? (
          <StatusPill tone="success" icon={<CheckCircle2 />}>
            {t('scope3.page.applied')}
          </StatusPill>
        ) : (
          <Button variant="secondary" size="sm" onClick={onUse}>
            {t('scope3.page.useThisEf')}
          </Button>
        )}
      </div>
    </div>
  )
}
