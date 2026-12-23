import { useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { BookOpenCheck, Check, Download, Lock, ShieldAlert } from 'lucide-react'
import {
  Banner,
  Button,
  PageHeader,
  SealCheck,
  Skeleton,
  SkeletonText,
  StateBoundary,
  StatusPill,
  notify,
} from '../../ui'
import { useFmt } from '../../lib/fmt'
import { reportsApi, type ContentDto } from './api'
import { useLifecycleMutations, useReportDetail, useReportPreview, useReportVersion } from './queries'
import { errorMessage, yearLabel } from './present'
import ReaderDocument from './reader/ReaderDocument'
import ReaderToc from './reader/ReaderToc'

function ReaderSkeleton() {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Skeleton height={14} width={200} />
        <Skeleton height={30} width={440} />
      </div>
      <div className="mx-auto max-w-[68ch] space-y-6">
        <Skeleton height={28} width={260} />
        <SkeletonText lines={6} />
        <SkeletonText lines={5} />
      </div>
    </div>
  )
}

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
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const preview = useReportPreview(reportId, versionId === null)
  const detail = useReportDetail(versionId === null ? reportId : '')
  const version = useReportVersion(reportId, versionId)
  const { markRead } = useLifecycleMutations(reportId)
  const q = versionId ? version : preview

  const content: ContentDto | undefined = versionId ? version.data?.content : preview.data?.content
  const hash = versionId ? (version.data?.contentHash ?? '') : (preview.data?.readingHash ?? '')
  const intact = version.data ? version.data.recomputedHash === version.data.contentHash : true
  const read = detail.data?.gates.iHaveRead === true

  const record = async () => {
    try {
      await markRead.mutateAsync(hash)
      notify.success(t('reports.reader.marked'))
    } catch (e) {
      notify.error(t('reports.reader.markFailed'), { description: errorMessage(e, t) })
      void preview.refetch()
    }
  }
  const download = () => {
    if (!versionId) return
    void reportsApi
      .downloadVersionPdf(reportId, versionId)
      .catch((e: unknown) => notify.error(t('reports.files.downloadFailed'), { description: errorMessage(e, t) }))
  }

  return (
    <StateBoundary
      loading={q.isPending}
      error={q.error}
      hasData={content !== undefined}
      onRetry={() => void q.refetch()}
      errorState={{ title: t('reports.reader.loadFailed'), body: errorMessage(q.error, t) }}
      skeleton={<ReaderSkeleton />}
    >
      {content && (
        <>
          <PageHeader
            breadcrumbs={[
              { label: t('reports.home.title'), to: '/reports' },
              { label: content.report.title, to: `/reports/${reportId}${versionId ? '?panel=signoff' : ''}` },
              { label: versionId ? (version.data?.label ?? '') : t('reports.reader.crumb') },
            ]}
            title={content.report.title}
            description={t('reports.reader.byline', {
              org: content.organisation.legalName ?? content.organisation.name,
              period: yearLabel(content.period.year, i18n.language),
            })}
            meta={
              versionId ? (
                <StatusPill tone={intact ? 'success' : 'danger'} icon={<Lock />}>
                  {version.data?.label}
                </StatusPill>
              ) : (
                <StatusPill tone="neutral">{t('reports.reader.draft')}</StatusPill>
              )
            }
            actions={
              versionId ? (
                <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={download}>
                  {t('reports.reader.downloadPdf')}
                </Button>
              ) : (
                <Button
                  icon={read ? <Check className="h-4 w-4" /> : <BookOpenCheck className="h-4 w-4" />}
                  variant={read ? 'secondary' : 'primary'}
                  loading={markRead.isPending}
                  disabled={read || detail.isPending}
                  onClick={() => void record()}
                >
                  {read ? t('reports.reader.alreadyRead') : t('reports.reader.markRead')}
                </Button>
              )
            }
          />

          <div className="grid gap-10 xl:grid-cols-[220px_minmax(0,1fr)_220px]">
            <aside className="hidden xl:block">
              <ReaderToc content={content} />
            </aside>
            <article className="mx-auto w-full max-w-measure pb-16">
              <div
                className={`mb-12 flex items-start gap-3 rounded-[var(--radius-lg)] border px-4 py-3 ${versionId ? 'border-[var(--border-default)] bg-[var(--bg-secondary)]' : 'border-[var(--border-subtle)]'}`}
              >
                {versionId ? (
                  intact ? (
                    <SealCheck size={22} label={t('reports.reader.intact')} />
                  ) : (
                    <ShieldAlert className="h-5 w-5 flex-shrink-0 text-[var(--status-danger)]" aria-hidden />
                  )
                ) : (
                  <BookOpenCheck className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
                )}
                <div className="min-w-0 space-y-0.5">
                  <p className="text-small text-[var(--text-primary)]">
                    {versionId ? t('reports.reader.versionNote') : t('reports.reader.draftNote')}
                  </p>
                  <p className="break-all font-mono text-caption text-[var(--text-tertiary)]" data-testid="reader-hash">
                    {versionId
                      ? t('reports.reader.versionHash', { label: version.data?.label ?? '', hash })
                      : t('reports.reader.readingHash', { hash: hash.slice(0, 12) })}
                  </p>
                </div>
              </div>
              {versionId && !intact && (
                <Banner tone="danger" className="mb-8">
                  {t('reports.signoff.hashBroken')}
                </Banner>
              )}
              <ReaderDocument content={content} />
              {content.period.endDate && (
                <p className="mt-16 border-t border-[var(--border-subtle)] pt-6 text-caption text-[var(--text-tertiary)]">
                  {t('reports.reader.colophon', {
                    org: content.organisation.legalName ?? content.organisation.name,
                    end: f.date(content.period.endDate),
                  })}
                </p>
              )}
            </article>
          </div>
        </>
      )}
    </StateBoundary>
  )
}
