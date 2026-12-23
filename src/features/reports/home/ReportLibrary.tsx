import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, PenLine } from 'lucide-react'
import { Progress, StatusPill, Table, TableFrame, Td, Th, Tr } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import type { ReportSummary } from '../api'
import { REPORT_STATE_TONE, yearLabel } from '../present'

/** Every report of the organisation, one row each: state, progress, current version. */
export default function ReportLibrary({ reports }: { reports: ReportSummary[] }) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const navigate = useNavigate()
  return (
    <TableFrame>
      <Table>
        <thead>
          <tr>
            <Th>{t('reports.home.colReport')}</Th>
            <Th>{t('reports.home.colState')}</Th>
            <Th>{t('reports.home.colProgress')}</Th>
            <Th>{t('reports.home.colVersion')}</Th>
            <Th numeric>{t('reports.home.colUpdated')}</Th>
          </tr>
        </thead>
        <tbody>
          {reports.map((r) => {
            const pct = r.sections.total ? (r.sections.final / r.sections.total) * 100 : 0
            return (
              <Tr
                key={r.id}
                interactive
                onClick={(e) => {
                  if (!(e.target as HTMLElement).closest('a')) void navigate(`/reports/${r.id}`)
                }}
              >
                <Td>
                  <Link
                    to={`/reports/${r.id}`}
                    className="font-medium text-[var(--text-primary)] hover:underline"
                    lang={r.language === 'zh' ? 'zh-CN' : 'en'}
                  >
                    {r.title}
                  </Link>
                  <div className="text-caption text-[var(--text-tertiary)]">
                    {yearLabel(r.year, i18n.language)} ·{' '}
                    {t(`reports.frameworks.${r.frameworkId}`, { defaultValue: r.frameworkId.toUpperCase() })}
                  </div>
                </Td>
                <Td>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusPill size="sm" tone={REPORT_STATE_TONE[r.state]}>
                      {t(`reports.state.${r.state}`)}
                    </StatusPill>
                    {r.awaitingMySignature && (
                      <StatusPill size="sm" tone="warning" icon={<PenLine />}>
                        {t('reports.home.awaitingMe')}
                      </StatusPill>
                    )}
                    {r.sections.stale > 0 && (
                      <StatusPill size="sm" tone="warning" icon={<AlertTriangle />}>
                        {t('reports.home.stale', { count: r.sections.stale })}
                      </StatusPill>
                    )}
                  </div>
                </Td>
                <Td>
                  <div className="flex min-w-40 items-center gap-3">
                    <Progress
                      value={pct}
                      size="xs"
                      className="max-w-28"
                      label={t('reports.home.progressAria')}
                      tone={pct >= 100 ? 'success' : 'brand'}
                    />
                    <span className="whitespace-nowrap text-caption tabular-nums text-[var(--text-secondary)]">
                      {r.sections.final}/{r.sections.total}
                    </span>
                  </div>
                </Td>
                <Td muted>
                  <span className="font-mono text-caption">{r.currentVersion?.label ?? '—'}</span>
                </Td>
                <Td numeric muted>
                  {f.tableDate(r.updatedAt)}
                </Td>
              </Tr>
            )
          })}
        </tbody>
      </Table>
    </TableFrame>
  )
}
