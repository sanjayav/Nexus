import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BadgeCheck, Download, FileCode2, FileText, MoreHorizontal, Share2, ShieldCheck } from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  IconButton,
  Menu,
  notify,
  SkeletonTable,
  StateBoundary,
  Table,
  TableFrame,
  Td,
  Th,
  Tooltip,
  Tr,
} from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import { reportsApi, type ArtifactDto } from '../api'
import { usePublishedArtifacts } from '../queries'
import { errorMessage, yearLabel } from '../present'
import ShareLinkSheet from '../home/ShareLinkSheet'

/**
 * Files published from locked report versions. Every download is the stored
 * render of a frozen version (PDF), or rendered from the renderer input that
 * was stored with it (Word, iXBRL); the verify link recomputes the hashes.
 */
export default function PublishedFiles() {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const q = usePublishedArtifacts()
  const [share, setShare] = useState<ArtifactDto | null>(null)
  const run = (p: Promise<unknown>) =>
    p.catch((e: unknown) => notify.error(t('reports.files.downloadFailed'), { description: errorMessage(e, t) }))
  const title = (a: ArtifactDto) =>
    a.report_title ??
    t('reports.files.legacyTitle', {
      year: a.period_year ? yearLabel(a.period_year, i18n.language) : '—',
      framework: a.framework_id.toUpperCase(),
    })

  return (
    <>
      <StateBoundary
        loading={q.isPending}
        error={q.error}
        hasData={q.data !== undefined}
        onRetry={() => void q.refetch()}
        errorState={{ title: t('reports.files.loadFailed'), body: errorMessage(q.error, t) }}
        skeleton={<SkeletonTable rows={3} />}
        empty={q.data?.length === 0}
        emptyState={
          <EmptyState
            framed
            density="compact"
            art="published"
            title={t('reports.files.emptyTitle')}
            body={t('reports.files.emptyBody')}
          />
        }
      >
        {() => (
          <TableFrame>
            <Table>
              <thead>
                <tr>
                  <Th>{t('reports.files.colFile')}</Th>
                  <Th>{t('reports.files.colPublished')}</Th>
                  <Th>{t('reports.files.colHash')}</Th>
                  <Th className="w-0">
                    <span className="sr-only">{t('reports.files.colActions')}</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {(q.data ?? []).map((a) => (
                  <Tr key={a.id}>
                    <Td>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-[var(--text-primary)]">{title(a)}</span>
                        {a.label && (
                          <Badge variant="outline" size="sm">
                            <span className="font-mono">{a.label}</span>
                          </Badge>
                        )}
                        {a.locale === 'zh-Hant' && (
                          <Badge size="sm">
                            <span lang="zh-HK">{t('reports.files.hantEdition')}</span>
                          </Badge>
                        )}
                        {a.anchored_at && (
                          <Tooltip content={t('reports.files.anchored')}>
                            <span className="inline-flex" aria-label={t('reports.files.anchored')} role="img">
                              <BadgeCheck className="h-4 w-4 text-[var(--status-success)]" />
                            </span>
                          </Tooltip>
                        )}
                      </div>
                    </Td>
                    <Td muted>
                      <div className="whitespace-nowrap tabular-nums">{f.tableDate(a.published_at)}</div>
                      <div className="text-caption">{a.published_by_name ?? '—'}</div>
                    </Td>
                    <Td muted>
                      <Tooltip content={<span className="break-all font-mono">{a.pdf_sha256}</span>}>
                        <span className="font-mono text-caption">{a.pdf_sha256.slice(0, 16)}…</span>
                      </Tooltip>
                    </Td>
                    <Td>
                      <div className="flex items-center justify-end gap-1">
                        <a
                          href={`/verify/${a.verification_token}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-md)] px-2.5 text-small font-medium text-[var(--text-secondary)] transition-colors duration-micro hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                          {t('reports.files.verify')}
                        </a>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<Download className="h-3.5 w-3.5" />}
                          onClick={() => void run(reportsApi.downloadArtifactPdf(a.id))}
                        >
                          PDF
                        </Button>
                        <Menu
                          aria-label={t('reports.files.more')}
                          width={200}
                          trigger={(props) => (
                            <IconButton
                              {...props}
                              label={t('reports.files.more')}
                              icon={<MoreHorizontal aria-hidden />}
                            />
                          )}
                          items={[
                            {
                              id: 'docx',
                              label: t('reports.files.downloadWord'),
                              icon: <FileText className="h-4 w-4" />,
                              onSelect: () => void run(reportsApi.downloadArtifactDocx(a.id)),
                            },
                            {
                              id: 'ixbrl',
                              label: t('reports.files.downloadIxbrl'),
                              icon: <FileCode2 className="h-4 w-4" />,
                              onSelect: () => void run(reportsApi.downloadArtifactIxbrl(a.id)),
                            },
                            { id: 'sep', separator: true },
                            {
                              id: 'share',
                              label: t('reports.files.share'),
                              icon: <Share2 className="h-4 w-4" />,
                              onSelect: () => setShare(a),
                            },
                          ]}
                        />
                      </div>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </TableFrame>
        )}
      </StateBoundary>
      {share && <ShareLinkSheet artifact={share} onClose={() => setShare(null)} />}
    </>
  )
}
