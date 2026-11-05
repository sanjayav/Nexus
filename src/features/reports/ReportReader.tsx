import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, BookOpenCheck, Download } from 'lucide-react'
import Button from '../../ui/Button'
import { Skeleton, StateBoundary, notify } from '../../ui'
import { formatCitedValue, pendingPlaceholder } from '../../../shared/reports/format'
import { reportsApi, type ContentDto } from './api'
import { errorMessage } from './present'

/**
 * /reports/:reportId/read — the whole report as a reader sees it.
 *   - Draft (read-through): the current content and its reading hash; "我已通读"
 *     records a receipt bound to that hash (gate R6).
 *   - ?version=<id>: a frozen candidate or locked version, with its content
 *     hash recomputed by the server.
 */
export default function ReportReader() {
  const { reportId = '' } = useParams()
  const [params] = useSearchParams()
  const versionId = params.get('version')
  const { t } = useTranslation()
  const [content, setContent] = useState<ContentDto | null>(null)
  const [hash, setHash] = useState('')
  const [meta, setMeta] = useState<{ label: string; intact: boolean } | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [read, setRead] = useState(false)

  const load = useCallback(async () => {
    try {
      if (versionId) {
        const v = await reportsApi.version(reportId, versionId)
        setContent(v.content); setHash(v.contentHash); setMeta({ label: v.label, intact: v.recomputedHash === v.contentHash })
      } else {
        const p = await reportsApi.preview(reportId)
        setContent(p.content); setHash(p.readingHash); setMeta(null)
        const d = await reportsApi.detail(reportId)
        setRead(d.gates.iHaveRead)
      }
      setError(null)
    } catch (e) { setError(e) }
  }, [reportId, versionId])
  useEffect(() => { void load() }, [load])

  const lang = content?.report.language ?? 'zh'
  const cites = useMemo(() => new Map((content?.citations ?? []).map(c => [c.id, c])), [content])

  const markRead = async () => {
    setBusy(true)
    try {
      await reportsApi.markRead(reportId, hash)
      setRead(true)
      notify.success(t('reports.reader.marked'))
    } catch (e) {
      notify.error(t('reports.reader.markFailed'), { description: errorMessage(e, t) })
      void load()
    } finally { setBusy(false) }
  }

  let lastChapter = ''
  return (
    <StateBoundary loading={!content && !error} error={error} hasData={!!content} onRetry={() => void load()}
      errorState={{ variant: 'error', title: t('reports.reader.loadFailed'), body: errorMessage(error, t) }}
      skeleton={<Skeleton height={480} />}>
      {content && (
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link to={`/reports/${reportId}${versionId ? '?panel=signoff' : ''}`} className="inline-flex items-center gap-1 text-caption text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"><ArrowLeft className="w-3.5 h-3.5" />{t('reports.reader.back')}</Link>
            {versionId ? (
              <Button size="sm" variant="secondary" icon={<Download className="w-3.5 h-3.5" />} onClick={() => void reportsApi.downloadVersionPdf(reportId, versionId).catch(e => notify.error(t('reports.files.downloadFailed'), { description: errorMessage(e, t) }))}>
                {t('reports.reader.downloadPdf')}
              </Button>
            ) : (
              <Button size="sm" variant={read ? 'secondary' : 'brand'} icon={<BookOpenCheck className="w-4 h-4" />} loading={busy} disabled={read} onClick={() => void markRead()}>
                {read ? t('reports.reader.alreadyRead') : t('reports.reader.markRead')}
              </Button>
            )}
          </div>
          <article className="surface-paper p-6 sm:p-10" lang={lang === 'zh' ? 'zh-CN' : 'en'}>
            <div className="text-caption text-[var(--text-tertiary)]">{content.organisation.name}</div>
            <h1 className="type-h1 text-[var(--text-primary)] mt-1">{content.report.title}</h1>
            <p className="text-caption text-[var(--text-tertiary)] mt-2 font-mono break-all" data-testid="reader-hash">
              {meta ? t('reports.reader.versionHash', { label: meta.label, hash }) : t('reports.reader.readingHash', { hash: hash.slice(0, 12) })}
            </p>
            {meta && !meta.intact && <p role="alert" className="text-small text-[var(--status-danger)] mt-2">{t('reports.signoff.hashBroken')}</p>}
            <div className="mt-8 space-y-6">
              {content.sections.map(s => {
                const showChapter = s.chapter !== lastChapter
                lastChapter = s.chapter
                return (
                  <section key={s.id}>
                    {showChapter && <h2 className="type-h2 text-[var(--text-primary)] mt-4 mb-3">{s.chapter}</h2>}
                    <h3 className="type-h3 text-[var(--text-primary)] mb-2">{s.number} {s.title}</h3>
                    {s.body.blocks.length === 0 && <p className="text-small text-[var(--text-tertiary)]">{t('reports.reader.emptySection')}</p>}
                    {s.body.blocks.map(b => {
                      const Tag = b.type === 'h' ? 'h4' : 'p'
                      return (
                        <Tag key={b.id} className={b.type === 'h' ? 'font-semibold mt-3 mb-1' : 'type-body leading-relaxed text-[var(--text-primary)] mb-3'}>
                          {b.runs.map((r, i) => {
                            if (r.t === 'text') return <span key={i}>{r.text}</span>
                            const c = cites.get(r.id)
                            const pinned = c?.value != null
                            return (
                              <span key={i} className={pinned ? 'font-semibold' : 'text-[var(--status-warning)]'} title={c ? `${c.label}${c.approvedBy?.name ? ` · ${c.approvedBy.name}` : ''}` : undefined}>
                                {pinned ? formatCitedValue(c!.value!, c!.unit, lang) : pendingPlaceholder(c?.label ?? '?', lang)}
                              </span>
                            )
                          })}
                        </Tag>
                      )
                    })}
                  </section>
                )
              })}
            </div>
          </article>
        </div>
      )}
    </StateBoundary>
  )
}
