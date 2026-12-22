import { useTranslation } from 'react-i18next'
import { CircleDashed } from 'lucide-react'
import type { GateResult } from '../../../../../shared/reports/lifecycle'
import { gateMessage } from '../../present'

/** The rules that still refuse a lifecycle step, one plain sentence each. */
export default function GateList({ gate, nameOf }: { gate: GateResult | null; nameOf: (id: string) => string }) {
  const { t } = useTranslation()
  if (!gate || gate.ok) return null
  return (
    <ul className="space-y-1.5" aria-label={t('reports.section.blockers')} data-testid="gate-blockers">
      {gate.failures.map((f, i) => (
        <li key={i} className="flex items-start gap-2 text-caption text-[var(--text-secondary)]">
          <CircleDashed className="mt-px h-3.5 w-3.5 flex-shrink-0 text-[var(--status-warning)]" aria-hidden />
          <span>{gateMessage(f, t, nameOf)}</span>
        </li>
      ))}
    </ul>
  )
}
