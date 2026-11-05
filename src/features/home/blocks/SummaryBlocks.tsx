import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CalendarClock, ExternalLink, ShieldCheck } from 'lucide-react'
import { useFmt } from '../../../lib/fmt'
import { REGIONS, residencyLabel } from '../../../../shared/regions'
import type { HomeAuditor, HomeDeadline, HomeOperator, HomeSummary } from '../../../../shared/home'
import HomeCard, { CardEmpty } from './HomeCard'
import { daysPhrase } from './dates'

/** Internal and exchange deadlines, with words for the countdown (not colour alone). */
export function DeadlineStrip({ deadlines }: { deadlines: HomeDeadline[] }) {
  const { t } = useTranslation()
  const f = useFmt()
  if (deadlines.length === 0) return null
  return (
    <ul className="flex flex-wrap gap-2" aria-label={t('home.deadline.aria')} data-home-block="deadlines">
      {deadlines.map(d => {
        const tone = d.daysLeft < 0 ? 'danger' : d.daysLeft <= 30 ? 'warning' : 'neutral'
        return (
          <li
            key={d.kind}
            data-deadline={d.kind}
            className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border px-3 py-2 type-small"
            style={{
              borderColor: tone === 'danger' ? 'var(--status-danger-line)' : tone === 'warning' ? 'var(--status-warning-line, var(--border-default))' : 'var(--border-subtle)',
              background: tone === 'danger' ? 'var(--status-danger-soft)' : tone === 'warning' ? 'var(--status-warning-soft)' : 'var(--bg-primary)',
            }}
          >
            <CalendarClock className="w-4 h-4 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
            <span className="min-w-0">
              <span className="block type-caption text-[var(--text-tertiary)]">{d.kind === 'internal' ? t('home.deadline.internal') : (d.title ?? t('home.deadline.exchange'))}</span>
              <span className="font-medium text-[var(--text-primary)]">{f.date(d.date)}</span>
              <span className={`ml-2 font-semibold tabular-nums ${tone === 'danger' ? 'text-[var(--status-danger)]' : 'text-[var(--text-secondary)]'}`}>{daysPhrase(t, d.daysLeft)}</span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Management summary in plain language, built only from real counts: the year's
 * figures, the report draft, signatures and the last published version.
 */
export function SummaryBlock({ summary, deadlines, nothingForYou, can }: { summary: HomeSummary; deadlines: HomeDeadline[]; nothingForYou?: boolean; can: (to: string) => boolean }) {
  const { t } = useTranslation()
  const f = useFmt()
  const a = summary.assignments
  const exchange = deadlines.find(d => d.kind === 'exchange')
  const internal = deadlines.find(d => d.kind === 'internal')
  const lines: string[] = []
  if (summary.year == null) lines.push(t('home.summary.noPeriod'))
  else lines.push(a.overdue > 0 ? t('home.summary.atRisk', { year: summary.year, count: a.overdue }) : t('home.summary.onTrack', { year: summary.year }))
  lines.push(a.total > 0 ? t('home.summary.data', { total: a.total, approved: a.approved, inReview: a.inReview, open: a.open }) : t('home.summary.noData'))
  if (exchange) {
    lines.push(exchange.daysLeft >= 0
      ? t('home.summary.deadline', { title: exchange.title ?? t('home.deadline.exchange'), date: f.date(exchange.date), count: exchange.daysLeft })
      : t('home.summary.deadlinePassed', { title: exchange.title ?? t('home.deadline.exchange'), date: f.date(exchange.date) }))
  } else if (internal) {
    lines.push(t('home.summary.internalDeadline', { date: f.date(internal.date) }))
  }
  if (summary.report) {
    lines.push(t('home.summary.report', { total: summary.report.sections.total, final: summary.report.sections.final }))
    if (summary.report.signatures) lines.push(t('home.summary.signing', { signed: summary.report.signatures.signed, required: summary.report.signatures.required }))
  } else if (summary.year != null) {
    lines.push(t('home.summary.reportNone'))
  }
  if (summary.lastPublished) lines.push(t('home.summary.published', { version: summary.lastPublished.version, date: f.date(summary.lastPublished.publishedAt) }))
  if (nothingForYou) lines.push(t('home.summary.nothingForYou'))

  const pct = a.total > 0 ? Math.round((a.approved / a.total) * 100) : 0
  return (
    <HomeCard id="home-summary" title={t('home.summary.title')} link={can('/reports') ? { to: '/reports', label: t('home.summary.open') } : null}>
      <div className="flex flex-col sm:flex-row gap-4">
        {a.total > 0 && (
          <div className="flex-shrink-0 sm:w-40">
            <p className="type-caption text-[var(--text-tertiary)]">{t('home.summary.approvedShare')}</p>
            <p className="type-figure text-[36px] leading-none tabular-nums text-[var(--text-primary)]">{f.percent(pct)}</p>
            <div className="mt-2 h-1.5 rounded-full bg-[var(--bg-tertiary)] overflow-hidden" aria-hidden>
              <div className="h-full bg-[var(--status-success)]" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
        <div className="space-y-1.5 type-body text-[var(--text-secondary)]" data-summary>
          {lines.map((l, i) => <p key={i}>{l}</p>)}
        </div>
      </div>
    </HomeCard>
  )
}

/** External auditor: read-only scope — evidence coverage, published versions with verify links, the trail. */
export function AuditorBlock({ auditor, can }: { auditor: HomeAuditor; can: (to: string) => boolean }) {
  const { t } = useTranslation()
  const f = useFmt()
  const view = can('/reports/auditor') ? { to: '/reports/auditor', label: t('home.auditor.open') } : null
  const share = auditor.approved > 0 ? Math.round((auditor.approvedWithEvidence / auditor.approved) * 100) : null
  return (
    <HomeCard id="home-auditor" title={t('home.auditor.title')} subtitle={t('home.auditor.sub')} link={view}>
      <dl className="grid grid-cols-2 gap-2 mb-4">
        <div className="rounded-[var(--radius-md)] bg-[var(--bg-secondary)] px-3 py-2.5">
          <dt className="type-caption text-[var(--text-tertiary)]">{t('home.auditor.coverage')}</dt>
          <dd className="type-figure text-[24px] leading-tight tabular-nums text-[var(--text-primary)]">{share == null ? '—' : f.percent(share)}</dd>
          <dd className="type-caption text-[var(--text-tertiary)]">{t('home.auditor.coverageValue', { with: auditor.approvedWithEvidence, total: auditor.approved })}</dd>
        </div>
        <div className="rounded-[var(--radius-md)] bg-[var(--bg-secondary)] px-3 py-2.5">
          <dt className="type-caption text-[var(--text-tertiary)]">{t('home.auditor.assurance')}</dt>
          <dd className="type-figure text-[24px] leading-tight tabular-nums text-[var(--text-primary)]">{auditor.assuranceOpen}</dd>
          <dd className="type-caption text-[var(--text-tertiary)]">{t('home.auditor.assuranceOpen', { count: auditor.assuranceOpen })}</dd>
        </div>
      </dl>
      <h3 className="type-small font-semibold text-[var(--text-secondary)] mb-1.5">{t('home.auditor.published')}</h3>
      {auditor.published.length === 0 ? (
        <CardEmpty title={t('home.auditor.emptyPublished')} />
      ) : (
        <ul className="divide-y divide-[var(--border-subtle)]">
          {auditor.published.map(p => {
            const verify = p.verificationToken ? `/verify/${encodeURIComponent(p.verificationToken)}` : null
            return (
              <li key={p.id} className="py-2 flex items-center gap-3">
                <ShieldCheck className="w-4 h-4 text-[var(--status-success)] flex-shrink-0" aria-hidden />
                <span className="flex-1 min-w-0 type-small text-[var(--text-primary)] truncate">
                  {t('home.auditor.version', { framework: p.frameworkId.toUpperCase(), version: p.version, date: f.date(p.publishedAt) })}
                </span>
                {verify && can(verify) && (
                  <Link to={verify} className="inline-flex items-center gap-1 type-small font-medium text-[var(--text-link)] hover:underline underline-offset-4 min-h-[36px]">
                    {t('home.auditor.verify')}<ExternalLink className="w-3 h-3" aria-hidden />
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {can('/admin/audit') && (
        <p className="mt-3"><Link to="/admin/audit" className="type-small font-medium text-[var(--text-link)] hover:underline underline-offset-4">{t('home.auditor.trail')}</Link></p>
      )}
    </HomeCard>
  )
}

/** Platform operator: tenant counts by status and residency region; the console does the rest. */
export function OperatorBlock({ operator, can }: { operator: HomeOperator; can: (to: string) => boolean }) {
  const { t, i18n } = useTranslation()
  const tn = operator.tenants
  return (
    <HomeCard id="home-operator" title={t('home.operator.title')} link={can('/console') ? { to: '/console', label: t('home.operator.console') } : null}>
      <dl className="grid grid-cols-3 gap-2 mb-4">
        {[['total', tn.total], ['active', tn.active], ['suspended', tn.suspended]].map(([k, v]) => (
          <div key={k} className="rounded-[var(--radius-md)] bg-[var(--bg-secondary)] px-3 py-2.5">
            <dt className="type-caption text-[var(--text-tertiary)]">{t(`home.operator.${k}`)}</dt>
            <dd className="type-figure text-[24px] leading-tight tabular-nums text-[var(--text-primary)]">{v}</dd>
          </div>
        ))}
      </dl>
      <h3 className="type-small font-semibold text-[var(--text-secondary)] mb-1.5">{t('home.operator.byRegion')}</h3>
      <ul className="space-y-1">
        {REGIONS.map(r => (
          <li key={r} className="flex items-center justify-between gap-3 type-small" data-region={r}>
            <span className="text-[var(--text-secondary)]">{residencyLabel(r, i18n.language ?? 'en')}</span>
            <span className="tabular-nums font-medium text-[var(--text-primary)]">{tn.byRegion[r] ?? 0}</span>
          </li>
        ))}
      </ul>
    </HomeCard>
  )
}
