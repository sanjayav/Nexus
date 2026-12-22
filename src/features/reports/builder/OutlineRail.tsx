import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Check } from 'lucide-react'
import { Progress } from '../../../ui'
import type { SectionStatus } from '../../../../shared/reports/lifecycle'
import type { SectionDto } from '../api'
import { chapterRepeatsTitle, groupByChapter } from '../present'

const DOT: Record<SectionStatus, string> = {
  not_started: 'border border-[var(--border-strong)]',
  drafting: 'bg-[var(--status-info)]',
  in_review: 'bg-[var(--status-warning)]',
  returned: 'bg-[var(--status-danger)]',
  final: '',
}

/**
 * 目录 — the table of contents rail: every section with its number, status
 * and owner. The button's accessible name starts with the section number.
 */
export default function OutlineRail({
  sections,
  activeId,
  onSelect,
  className = '',
}: {
  sections: SectionDto[]
  activeId: string | null
  onSelect: (id: string) => void
  className?: string
}) {
  const { t } = useTranslation()
  const final = sections.filter((s) => s.status === 'final').length
  const chapters = useMemo(() => groupByChapter(sections), [sections])

  return (
    <nav
      aria-label={t('reports.builder.outline')}
      className={`lg:sticky lg:top-4 lg:max-h-[calc(100vh-var(--topbar-h)-2rem)] lg:overflow-y-auto lg:pr-1 ${className}`}
    >
      <div className="mb-4 px-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-small font-medium text-[var(--text-primary)]">{t('reports.builder.outline')}</span>
          <span className="text-caption tabular-nums text-[var(--text-tertiary)]">
            {t('reports.builder.outlineProgress', { final, total: sections.length })}
          </span>
        </div>
        <Progress
          value={sections.length ? (final / sections.length) * 100 : 0}
          size="xs"
          className="mt-2"
          label={t('reports.home.progressAria')}
        />
      </div>
      <div className="space-y-4">
        {chapters.map((c) => (
          <div key={c.chapter}>
            {!chapterRepeatsTitle(
              c.chapter,
              c.sections.map((s) => s.title),
            ) && <div className="mb-1 px-2 text-caption text-[var(--text-tertiary)]">{c.chapter}</div>}
            <ul className="space-y-px">
              {c.sections.map((s) => {
                const active = s.id === activeId
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(s.id)}
                      aria-current={active ? 'true' : undefined}
                      className={[
                        'group relative flex w-full items-start gap-2 rounded-[var(--radius-md)] px-2 py-1.5 text-left transition-colors duration-micro',
                        active ? 'bg-[var(--bg-active)]' : 'hover:bg-[var(--bg-hover)]',
                      ].join(' ')}
                    >
                      {active && (
                        <span
                          aria-hidden
                          className="absolute -left-px top-2 bottom-2 w-0.5 rounded-full bg-[var(--color-signal)]"
                        />
                      )}
                      <span className="w-7 flex-shrink-0 pt-px text-caption tabular-nums text-[var(--text-tertiary)]">
                        {s.number}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className={`block text-small leading-5 ${active ? 'font-medium text-[var(--text-primary)]' : 'text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]'}`}
                        >
                          {s.title}
                        </span>
                        {s.ownerName && (
                          <span className="block truncate text-caption text-[var(--text-tertiary)]">{s.ownerName}</span>
                        )}
                      </span>
                      <span className="flex flex-shrink-0 items-center gap-1 pt-1">
                        {s.stale && (
                          <AlertTriangle
                            className="h-3.5 w-3.5 text-[var(--status-warning)]"
                            aria-label={t('reports.section.staleFlag')}
                          />
                        )}
                        {s.status === 'final' ? (
                          <Check className="h-3.5 w-3.5 text-[var(--status-success)]" strokeWidth={2.5} aria-hidden />
                        ) : (
                          <span aria-hidden className={`mt-[3px] h-2 w-2 rounded-full ${DOT[s.status]}`} />
                        )}
                        <span className="sr-only">{t(`reports.sectionStatus.${s.status}`)}</span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  )
}
