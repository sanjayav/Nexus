import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CalendarPlus, FilePlus2, PenLine, ShieldCheck } from 'lucide-react'
import PageHeader from '../../ui/PageHeader'
import JourneyBar from '../../components/JourneyBar'
import Button from '../../ui/Button'
import { EmptyState, SkeletonCard, StateBoundary, StatusPill, notify, useConfirm } from '../../ui'
import { useFmt } from '../../lib/fmt'
import { orgStore, type AssuranceRequest, type ReportingPeriod } from '../../lib/orgStore'
import { reportsApi, type ArtifactDto, type ReportList, type ReportSummary } from './api'
import { REPORT_STATE_TONE, errorMessage, yearLabel } from './present'
import CreateReportSheet from './components/CreateReportSheet'
import PublishedFiles from './components/PublishedFiles'
import { AssuranceRow, RequestAssuranceSheet } from './components/AssuranceRequests'

/**
 * /reports — every report of the organisation (one per reporting period),
 * where each one stands in the lifecycle, what is waiting for me, the files
 * published from locked versions, and assurance engagements.
 */
export default function ReportsHome() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const confirm = useConfirm()
  const [list, setList] = useState<ReportList | null>(null)
  const [artifacts, setArtifacts] = useState<ArtifactDto[]>([])
  const [periods, setPeriods] = useState<ReportingPeriod[]>([])
  const [assurance, setAssurance] = useState<AssuranceRequest[]>([])
  const [assurancePeriod, setAssurancePeriod] = useState('')
  const [assuranceOpen, setAssuranceOpen] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [loading, setLoading] = useState(true)
  const [createOpen, setCreateOpen] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [l, a] = await Promise.all([reportsApi.list(), reportsApi.artifacts()])
      setList(l)
      setArtifacts(a)
      setError(null)
      // Assurance needs reports.publish; a missing permission must not hide the reports.
      const [ps, asr] = await Promise.all([orgStore.listPeriods().catch(() => []), orgStore.listAssuranceRequests().catch(() => [])])
      setPeriods(ps)
      setAssurance(asr)
      setAssurancePeriod(cur => cur || l.reports[0]?.periodId || ps[0]?.id || '')
    } catch (e) {
      setError(e)
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { void load() }, [load])

  // "+ New report" in the top bar lands here with ?action=new-report.
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    if (params.get('action') !== 'new-report' || !list) return
    if (list.can.create) setCreateOpen(true)
    const next = new URLSearchParams(params)
    next.delete('action')
    setParams(next, { replace: true })
  }, [params, setParams, list])

  const free = useMemo(() => (list?.periods ?? []).filter(p => !p.has_report), [list])
  const waiting = (list?.reports ?? []).filter(r => r.awaitingMySignature)
  const period = periods.find(p => p.id === assurancePeriod) ?? null

  return (
    <div className="space-y-8">
      <PageHeader
        journey={<JourneyBar variant="compact" highlight="publish" />}
        eyebrow={t('reports.home.eyebrow')}
        title={t('reports.home.title')}
        subtitle={t('reports.home.subtitle')}
        actions={list?.can.create ? (
          <Button variant="brand" icon={<FilePlus2 className="w-4 h-4" />} onClick={() => setCreateOpen(true)} disabled={free.length === 0}
            title={free.length === 0 ? t('reports.home.noFreePeriod') : undefined}>
            {t('reports.home.create')}
          </Button>
        ) : undefined}
      />

      <StateBoundary
        loading={loading && !list}
        error={error}
        hasData={!!list}
        onRetry={() => void load()}
        errorState={{ variant: 'error', title: t('reports.home.loadFailed'), body: errorMessage(error, t) }}
        skeleton={<div className="space-y-4"><SkeletonCard /><SkeletonCard /></div>}
      >
        {list && (
          <div className="space-y-10">
            {waiting.length > 0 && (
              <section aria-labelledby="sign-h" className="surface-paper p-4 sm:p-5 border-l-4 border-[var(--status-warning)]">
                <h2 id="sign-h" className="type-h3 text-[var(--text-primary)] flex items-center gap-2"><PenLine className="w-4 h-4" aria-hidden />{t('reports.home.awaitingTitle')}</h2>
                <ul className="mt-3 space-y-2">
                  {waiting.map(r => (
                    <li key={r.id} className="flex flex-wrap items-center gap-2">
                      <Link to={`/reports/${r.id}?panel=signoff`} className="type-small font-semibold text-[var(--color-brand-strong)] hover:underline">{r.title}</Link>
                      <span className="text-caption text-[var(--text-tertiary)]">{r.currentVersion?.label}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section aria-labelledby="reports-h">
              <h2 id="reports-h" className="type-h3 text-[var(--text-primary)]">{t('reports.home.listTitle')}</h2>
              <p className="type-small text-[var(--text-secondary)] mt-0.5 mb-3">{t('reports.home.listSubtitle')}</p>
              {list.reports.length === 0 ? (
                <EmptyState
                  framed
                  art="setup"
                  title={t('reports.home.emptyTitle')}
                  body={list.can.create ? (free.length > 0 ? t('reports.home.emptyBody') : t('reports.home.emptyNoPeriod')) : t('reports.home.emptyReader')}
                  cta={list.can.create
                    ? (free.length > 0
                      ? { label: t('reports.home.create'), onClick: () => setCreateOpen(true), icon: <FilePlus2 className="w-4 h-4" /> }
                      : { label: t('reports.home.createPeriod'), to: '/admin/periods', icon: <CalendarPlus className="w-4 h-4" /> })
                    : undefined}
                />
              ) : (
                <ul className="grid gap-3 md:grid-cols-2">
                  {list.reports.map(r => <ReportCard key={r.id} r={r} lang={i18n.language} />)}
                </ul>
              )}
            </section>

            <section aria-labelledby="files-h">
              <h2 id="files-h" className="type-h3 text-[var(--text-primary)]">{t('reports.files.title')}</h2>
              <p className="type-small text-[var(--text-secondary)] mt-0.5 mb-3">{t('reports.files.subtitle')}</p>
              <PublishedFiles artifacts={artifacts} />
            </section>

            {periods.length > 0 && (
              <section aria-labelledby="assurance-h">
                <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
                  <div>
                    <h2 id="assurance-h" className="type-h3 text-[var(--text-primary)]">{t('publishing.assurance.title')}</h2>
                    <p className="type-small text-[var(--text-secondary)] mt-0.5 max-w-3xl">{t('reports.home.assuranceSubtitle')}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={t('reports.home.assurancePeriod')}
                      value={assurancePeriod}
                      onChange={e => setAssurancePeriod(e.target.value)}
                      className="h-9 px-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-primary)] type-small text-[var(--text-primary)]"
                    >
                      {periods.map(p => <option key={p.id} value={p.id}>{`${yearLabel(p.year, i18n.language)} · ${p.framework_id.toUpperCase()}`}</option>)}
                    </select>
                    <Button variant="secondary" icon={<ShieldCheck className="w-4 h-4" />} onClick={() => setAssuranceOpen(true)} disabled={!period}>
                      {t('publishing.actions.requestAssurance')}
                    </Button>
                  </div>
                </div>
                {assurance.filter(a => a.period_id === assurancePeriod).length === 0 ? (
                  <EmptyState framed density="compact" art="setup" title={t('publishing.assurance.emptyTitle')} body={t('publishing.assurance.emptyDesc')} />
                ) : (
                  <div className="space-y-3">
                    {assurance.filter(a => a.period_id === assurancePeriod).map((a, i) => (
                      <AssuranceRow key={a.id} req={a} i={i} onChange={() => void load()} confirm={confirm} />
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </StateBoundary>

      {list && (
        <CreateReportSheet
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          periods={free}
          outline={list.outline}
          onCreated={id => { setCreateOpen(false); notify.success(t('reports.create.done')); navigate(`/reports/${id}`) }}
        />
      )}
      {period && (
        <RequestAssuranceSheet
          open={assuranceOpen}
          onOpenChange={setAssuranceOpen}
          period={period}
          onCreated={() => { notify.success(t('publishing.modal.created')); void load() }}
        />
      )}
    </div>
  )
}

function ReportCard({ r, lang }: { r: ReportSummary; lang: string }) {
  const { t } = useTranslation()
  const f = useFmt()
  const pct = r.sections.total === 0 ? 0 : Math.round((r.sections.final / r.sections.total) * 100)
  return (
    <li>
      <Link to={`/reports/${r.id}`} className="block surface-paper p-4 sm:p-5 hover:border-[var(--border-strong)] transition-colors duration-micro h-full">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="type-small font-semibold text-[var(--text-primary)] break-words" lang={r.language === 'zh' ? 'zh-CN' : 'en'}>{r.title}</div>
            <div className="text-caption text-[var(--text-tertiary)] mt-0.5">
              {t('reports.home.cardMeta', { period: yearLabel(r.year, lang), owner: r.ownerName ?? '—' })}
            </div>
          </div>
          <StatusPill tone={REPORT_STATE_TONE[r.state]} size="sm">{t(`reports.state.${r.state}`)}</StatusPill>
        </div>
        <div className="mt-4">
          <div className="flex justify-between text-caption text-[var(--text-secondary)]">
            <span>{t('reports.home.progress', { final: r.sections.final, total: r.sections.total })}</span>
            {r.currentVersion && <span className="font-mono">{r.currentVersion.label}</span>}
          </div>
          <div className="mt-1.5 h-1.5 rounded-full bg-[var(--bg-secondary)] overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t('reports.home.progressAria')}>
            <div className="h-full bg-[var(--color-brand)]" style={{ width: `${pct}%` }} />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {r.sections.mine > 0 && <StatusPill tone="info" size="sm">{t('reports.home.mine', { count: r.sections.mine })}</StatusPill>}
          {r.sections.stale > 0 && <StatusPill tone="warning" size="sm" icon={<AlertTriangle />}>{t('reports.home.stale', { count: r.sections.stale })}</StatusPill>}
          {r.awaitingMySignature && <StatusPill tone="warning" size="sm" icon={<PenLine />}>{t('reports.home.awaitingMe')}</StatusPill>}
          {r.nextDue && r.state === 'drafting' && <span className="text-caption text-[var(--text-tertiary)]">{t('reports.home.nextDue', { date: f.date(r.nextDue) })}</span>}
        </div>
      </Link>
    </li>
  )
}
