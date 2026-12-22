import { useTranslation } from 'react-i18next'
import { ArrowRight, CheckCircle2, Users } from 'lucide-react'
import { useFmt } from '../../../lib/fmt'
import { Button, Progress } from '../../../ui'
import { sectionLabel, subsectionLabel } from '../../../components/value-entry/labels'
import type { RailSectionSummary } from './model'

const ROWS = [
  { key: 'approved', color: 'var(--chart-s1)', label: 'disclosureEditor.summary.approved' },
  { key: 'inReview', color: 'var(--chart-s2)', label: 'disclosureEditor.summary.inReview' },
  { key: 'drafted', color: 'var(--chart-s3)', label: 'disclosureEditor.summary.drafted' },
  { key: 'notStarted', color: 'var(--bg-tertiary)', label: 'disclosureEditor.summary.notStarted' },
] as const

/** Rail content with no cell selected: progress of the subsection (or framework) in view and the next empty cell. */
export default function RailSummary({
  summary,
  onOpenCell,
}: {
  summary: RailSectionSummary | null
  onOpenCell?: (id: string) => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  if (!summary) return <p className="p-6 text-small text-[var(--text-tertiary)]">{t('disclosureEditor.rail.empty')}</p>
  const done = summary.approved + summary.inReview
  const pct = summary.total > 0 ? Math.round((done / summary.total) * 100) : 0
  const next = summary.nextOpenId

  return (
    <div className="space-y-6 p-5">
      <div>
        {summary.scope === 'subsection' && (
          <p className="text-caption font-medium text-[var(--color-brand)]">
            {sectionLabel(t, summary.section, summary.sectionZh)}
          </p>
        )}
        <h2 className="type-h3 mt-0.5 text-[var(--text-primary)]">
          {summary.scope === 'subsection'
            ? subsectionLabel(t, summary.subsection, summary.subsectionZh)
            : t('disclosureEditor.summary.wholeFramework')}
        </h2>
      </div>

      <div>
        <p className="type-figure text-h1 text-[var(--text-primary)]">{t('disclosureEditor.progress.pct', { pct })}</p>
        <p className="mt-0.5 text-caption text-[var(--text-secondary)]">
          {t('disclosureEditor.summary.progress', { done: f.number(done), total: f.number(summary.total) })}
        </p>
        <Progress
          className="mt-3"
          value={pct}
          tone="brand"
          label={t('disclosureEditor.summary.progress', { done, total: summary.total })}
        />
      </div>

      <ul className="space-y-2">
        {ROWS.map((r) => (
          <li key={r.key} className="flex items-center gap-2.5 text-small">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: r.color }} aria-hidden />
            <span className="flex-1 text-[var(--text-secondary)]">{t(r.label)}</span>
            <span className="font-semibold tabular-nums text-[var(--text-primary)]">{f.number(summary[r.key])}</span>
          </li>
        ))}
      </ul>

      {summary.owners.length > 0 && (
        <div>
          <p className="mb-1.5 inline-flex items-center gap-1.5 text-caption font-medium text-[var(--text-tertiary)]">
            <Users className="h-3.5 w-3.5" aria-hidden />
            {t('disclosureEditor.summary.owners')}
          </p>
          <p className="text-small text-[var(--text-primary)]">
            {summary.owners.join(t('disclosureEditor.document.listSep'))}
          </p>
        </div>
      )}

      {next && onOpenCell ? (
        <Button
          fullWidth
          onClick={() => onOpenCell(next)}
          icon={<ArrowRight className="h-4 w-4" aria-hidden />}
          iconPosition="right"
          className="justify-between"
        >
          {t('disclosureEditor.summary.nextOpen')}
        </Button>
      ) : (
        <p className="inline-flex items-center gap-1.5 text-small text-[var(--status-success)]">
          <CheckCircle2 className="h-4 w-4" aria-hidden />
          {t('disclosureEditor.summary.allFilled')}
        </p>
      )}
      <p className="text-caption text-[var(--text-tertiary)]">{t('disclosureEditor.summary.hint')}</p>
    </div>
  )
}
