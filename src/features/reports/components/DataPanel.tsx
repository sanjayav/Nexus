import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, RefreshCw, Search, Sparkles } from 'lucide-react'
import { Button, EmptyState, Input, SegmentedControl, Skeleton, StateBoundary, StatusPill, notify } from '../../../ui'
import { formatCitedValue } from '../../../../shared/reports/format'
import type { CitationStatus } from '../../../../shared/reports/lifecycle'
import { compareCodes } from '../../../lib/itemOrder'
import type { CitationDto, SectionDto, SourceDto } from '../api'
import { useReportSources, useSectionMutations } from '../queries'
import { chipView, errorMessage } from '../present'

const CITATION_TONE: Record<CitationStatus, 'success' | 'warning' | 'danger'> = {
  ok: 'success',
  unapproved: 'warning',
  available: 'warning',
  reopened: 'danger',
  changed: 'danger',
  missing: 'danger',
}

/**
 * 数据: the values this report may cite (its reporting year, this
 * organisation), suggested and approved first, and the citations of the open
 * section with their live status — accept the re-approved value of a
 * changed one here.
 */
export default function DataPanel({
  reportId,
  section,
  citations,
  language,
  canInsert,
  onInsert,
}: {
  reportId: string
  section: SectionDto | null
  citations: CitationDto[]
  language: 'zh' | 'en'
  canInsert: boolean
  onInsert: (s: SourceDto) => void
}) {
  const { t, i18n } = useTranslation()
  const zh = i18n.language.startsWith('zh')
  const sources = useReportSources(reportId, section?.key ?? null)
  const { accept } = useSectionMutations(reportId)
  const [q, setQ] = useState('')
  const [scope, setScope] = useState<'all' | 'approved'>('all')

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return (sources.data ?? [])
      .filter((s) => scope === 'all' || s.approved)
      .filter(
        (s) =>
          !needle ||
          [s.code, s.lineItem, s.lineItemZh ?? '', s.entityName ?? ''].some((x) => x.toLowerCase().includes(needle)),
      )
      .sort(
        (a, b) =>
          Number(b.suggested) - Number(a.suggested) ||
          Number(b.approved) - Number(a.approved) ||
          compareCodes(a.code, b.code),
      )
  }, [sources.data, q, scope])

  const mine = section ? citations.filter((c) => c.sectionId === section.id) : []
  const label = (s: SourceDto) => (zh ? s.lineItemZh || s.lineItem : s.lineItem)

  const acceptValue = async (c: CitationDto) => {
    try {
      await accept.mutateAsync(c.id)
      notify.success(t('reports.data.accepted'))
    } catch (e) {
      notify.error(t('reports.data.acceptFailed'), { description: errorMessage(e, t) })
    }
  }

  return (
    <div className="space-y-6">
      {section && mine.length > 0 && (
        <section aria-labelledby="cited-h">
          <h3 id="cited-h" className="mb-2 text-small font-medium text-[var(--text-primary)]">
            {t('reports.data.cited', { count: mine.length })}
          </h3>
          <ul className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-lg)] border border-[var(--border-subtle)]">
            {mine.map((c) => (
              <li key={c.id} className="px-3 py-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-caption text-[var(--text-tertiary)]">{c.label}</div>
                    <div className="text-small font-medium tabular-nums text-[var(--text-primary)]">
                      {chipView(c, language, t).text}
                    </div>
                  </div>
                  <StatusPill size="sm" tone={CITATION_TONE[c.status]}>
                    {t(`reports.citation.${c.status}`)}
                  </StatusPill>
                </div>
                {(c.status === 'changed' || c.status === 'available') && section.can.accept && (
                  <Button
                    size="xs"
                    variant="secondary"
                    className="mt-2"
                    icon={<RefreshCw className="h-3 w-3" />}
                    loading={accept.isPending && accept.variables === c.id}
                    onClick={() => void acceptValue(c)}
                  >
                    {t('reports.data.accept', {
                      value:
                        c.current?.value != null ? formatCitedValue(c.current.value, c.current.unit, language) : '—',
                    })}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="sources-h">
        <h3 id="sources-h" className="text-small font-medium text-[var(--text-primary)]">
          {t('reports.data.sourcesTitle')}
        </h3>
        <p className="mb-3 mt-0.5 text-caption text-[var(--text-tertiary)]">
          {canInsert ? t('reports.data.hintInsert') : t('reports.data.hintEdit')}
        </p>
        <div className="mb-3 space-y-2">
          <Input
            size="sm"
            icon={<Search />}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('reports.data.search')}
            aria-label={t('reports.data.search')}
          />
          <SegmentedControl
            size="sm"
            fullWidth
            aria-label={t('reports.data.filter')}
            value={scope}
            onChange={setScope}
            options={[
              { value: 'all', label: t('reports.data.all') },
              { value: 'approved', label: t('reports.data.approvedOnly') },
            ]}
          />
        </div>
        <StateBoundary
          loading={sources.isPending}
          error={sources.error}
          hasData={sources.data !== undefined}
          onRetry={() => void sources.refetch()}
          compact
          errorState={{ title: t('reports.data.loadFailed'), body: errorMessage(sources.error, t) }}
          skeleton={
            <div className="space-y-2">
              <Skeleton height={64} />
              <Skeleton height={64} />
              <Skeleton height={64} />
            </div>
          }
          empty={shown.length === 0}
          emptyState={
            q || scope !== 'all' ? (
              <EmptyState
                variant="filtered"
                density="compact"
                art={false}
                onClearFilters={() => {
                  setQ('')
                  setScope('all')
                }}
              />
            ) : (
              { density: 'compact', art: false, title: t('reports.data.emptyTitle'), body: t('reports.data.emptyBody') }
            )
          }
        >
          <ul className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-lg)] border border-[var(--border-subtle)]">
            {shown.map((s) => (
              <li
                key={s.assignmentId}
                className="group px-3 py-2.5 transition-colors duration-micro hover:bg-[var(--bg-hover)]"
                data-testid="source-row"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-caption text-[var(--text-tertiary)]">
                      <span className="font-mono">{s.code}</span>
                      {s.suggested && (
                        <span className="inline-flex items-center gap-0.5 text-[var(--color-brand)]">
                          <Sparkles className="h-3 w-3" aria-hidden />
                          {t('reports.data.suggested')}
                        </span>
                      )}
                    </div>
                    <div className="text-small leading-5 text-[var(--text-primary)]">{label(s)}</div>
                    {s.entityName && (
                      <div className="truncate text-caption text-[var(--text-tertiary)]">{s.entityName}</div>
                    )}
                  </div>
                  <StatusPill size="sm" tone={s.approved ? 'success' : 'warning'}>
                    {s.approved
                      ? t('reports.data.approved')
                      : t(`reports.data.status.${s.status}`, { defaultValue: s.status })}
                  </StatusPill>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className="text-small font-medium tabular-nums text-[var(--text-primary)]">
                    {s.value != null ? formatCitedValue(s.value, s.unit, language) : '—'}
                  </span>
                  <Button
                    size="xs"
                    variant="secondary"
                    icon={<Plus className="h-3 w-3" />}
                    disabled={!canInsert}
                    onClick={() => onInsert(s)}
                    aria-label={t('reports.data.insertAria', { item: label(s) })}
                  >
                    {t('reports.data.insert')}
                  </Button>
                </div>
                {s.approved && s.approvedByName && (
                  <div className="mt-1 text-caption text-[var(--text-tertiary)]">
                    {t('reports.data.approvedBy', { name: s.approvedByName, date: (s.approvedAt ?? '').slice(0, 10) })}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </StateBoundary>
      </section>
    </div>
  )
}
