import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, RefreshCw, Search } from 'lucide-react'
import Button from '../../../ui/Button'
import { EmptyState, Skeleton, StatusPill, notify } from '../../../ui'
import { formatCitedValue } from '../../../../shared/reports/format'
import { reportsApi, type CitationDto, type SectionDto, type SourceDto } from '../api'
import { chipView, errorMessage } from '../present'

/**
 * 数据: the values this report may cite (its reporting year, this
 * organisation), approved first, and the citations of the open section with
 * their live status — accept the re-approved value of a changed one here.
 */
export default function DataPanel({ reportId, section, citations, language, canInsert, onInsert, onChanged }: {
  reportId: string
  section: SectionDto | null
  citations: CitationDto[]
  language: 'zh' | 'en'
  canInsert: boolean
  onInsert: (s: SourceDto) => void
  onChanged: () => void
}) {
  const { t, i18n } = useTranslation()
  const zh = i18n.language.startsWith('zh')
  const [sources, setSources] = useState<SourceDto[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [approvedOnly, setApprovedOnly] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    setSources(null)
    reportsApi.sources(reportId, section?.key).then(s => { if (live) setSources(s) }).catch(e => { if (live) setError(errorMessage(e, t)) })
    return () => { live = false }
  }, [reportId, section?.key, t])

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return (sources ?? [])
      .filter(s => !approvedOnly || s.approved)
      .filter(s => !needle || [s.code, s.lineItem, s.lineItemZh ?? '', s.entityName ?? ''].some(x => x.toLowerCase().includes(needle)))
      .sort((a, b) => Number(b.suggested) - Number(a.suggested) || Number(b.approved) - Number(a.approved) || a.code.localeCompare(b.code))
  }, [sources, q, approvedOnly])

  const mine = section ? citations.filter(c => c.sectionId === section.id) : []

  const accept = async (c: CitationDto) => {
    setBusy(c.id)
    try {
      await reportsApi.acceptValue(c.id)
      notify.success(t('reports.data.accepted'))
      onChanged()
    } catch (e) {
      notify.error(t('reports.data.acceptFailed'), { description: errorMessage(e, t) })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-5">
      {section && mine.length > 0 && (
        <section aria-labelledby="cited-h">
          <h3 id="cited-h" className="text-small font-semibold text-[var(--text-primary)] mb-2">{t('reports.data.cited', { count: mine.length })}</h3>
          <ul className="space-y-2">
            {mine.map(c => {
              const v = chipView(c, language, t)
              return (
                <li key={c.id} className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-2.5">
                  <div className="text-caption text-[var(--text-secondary)]">{c.label}</div>
                  <div className="flex items-center justify-between gap-2 mt-1">
                    <span className="type-small font-semibold text-[var(--text-primary)]">{v.text}</span>
                    <StatusPill size="sm" tone={c.status === 'ok' ? 'success' : c.status === 'unapproved' || c.status === 'available' ? 'warning' : 'danger'}>
                      {t(`reports.citation.${c.status}`)}
                    </StatusPill>
                  </div>
                  {(c.status === 'changed' || c.status === 'available') && section.can.accept && (
                    <Button size="xs" variant="secondary" className="mt-2" icon={<RefreshCw className="w-3 h-3" />} loading={busy === c.id} onClick={() => void accept(c)}>
                      {t('reports.data.accept', { value: c.current?.value != null ? formatCitedValue(c.current.value, c.current.unit, language) : '—' })}
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <section aria-labelledby="sources-h">
        <h3 id="sources-h" className="text-small font-semibold text-[var(--text-primary)]">{t('reports.data.sourcesTitle')}</h3>
        <p className="text-caption text-[var(--text-tertiary)] mt-0.5 mb-2">{canInsert ? t('reports.data.hintInsert') : t('reports.data.hintEdit')}</p>
        <div className="relative mb-2">
          <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]" aria-hidden />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('reports.data.search')} aria-label={t('reports.data.search')}
            className="w-full h-9 pl-8 pr-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-primary)] type-small text-[var(--text-primary)] outline-none focus:border-[var(--border-focus)]" />
        </div>
        <label className="flex items-center gap-2 text-caption text-[var(--text-secondary)] mb-3">
          <input type="checkbox" checked={approvedOnly} onChange={e => setApprovedOnly(e.target.checked)} />
          {t('reports.data.approvedOnly')}
        </label>
        {error && <p role="alert" className="text-small text-[var(--status-danger)]">{error}</p>}
        {!sources && !error && <div className="space-y-2"><Skeleton height={56} /><Skeleton height={56} /></div>}
        {sources && shown.length === 0 && <EmptyState density="compact" art={false} title={t('reports.data.emptyTitle')} body={t('reports.data.emptyBody')} />}
        <ul className="space-y-2">
          {shown.map(s => (
            <li key={s.assignmentId} className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-2.5" data-testid="source-row">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-caption text-[var(--text-tertiary)] font-mono">{s.code}{s.suggested && <span className="ml-1.5 font-sans text-[var(--color-brand-strong)]">{t('reports.data.suggested')}</span>}</div>
                  <div className="type-small text-[var(--text-primary)] break-words">{zh ? (s.lineItemZh || s.lineItem) : s.lineItem}</div>
                  {s.entityName && <div className="text-caption text-[var(--text-tertiary)]">{s.entityName}</div>}
                </div>
                <StatusPill size="sm" tone={s.approved ? 'success' : 'warning'}>{s.approved ? t('reports.data.approved') : t(`reports.data.status.${s.status}`, { defaultValue: s.status })}</StatusPill>
              </div>
              <div className="flex items-center justify-between gap-2 mt-1.5">
                <span className="type-small font-semibold tabular-nums text-[var(--text-primary)]">{s.value != null ? formatCitedValue(s.value, s.unit, language) : '—'}</span>
                <Button size="xs" variant="secondary" icon={<Plus className="w-3 h-3" />} disabled={!canInsert} onClick={() => onInsert(s)}
                  aria-label={t('reports.data.insertAria', { item: zh ? (s.lineItemZh || s.lineItem) : s.lineItem })}>
                  {t('reports.data.insert')}
                </Button>
              </div>
              {s.approved && s.approvedByName && <div className="text-caption text-[var(--text-tertiary)] mt-1">{t('reports.data.approvedBy', { name: s.approvedByName, date: (s.approvedAt ?? '').slice(0, 10) })}</div>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
