import { useTranslation } from 'react-i18next'
import { AlertOctagon, AlertTriangle, CheckCircle2, Info } from 'lucide-react'
import type { Anomaly } from '../../../lib/api/anomalies'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import { useFmt } from '../../../lib/fmt'
import { usePriorValue, type PriorValue } from './queries'

/** Year-on-year change above this share asks the decider to verify. */
const VARIANCE_LIMIT = 20

function yoy(current: number | null, prior: PriorValue | null | undefined): number | null {
  if (current == null || !prior || prior.value === 0) return null
  return ((current - prior.value) / Math.abs(prior.value)) * 100
}

/** The submitted figure (or narrative) with its checks — the thing being decided, pinned on top. */
export default function FigurePanel({ a, flags }: { a: QuestionAssignment; flags: Anomaly[] }) {
  const { t } = useTranslation()
  const narrative = a.response_type === 'narrative'
  return (
    <section className="surface-paper overflow-hidden" aria-label={t('workflowQueue.detail.figureAria')}>
      {narrative ? (
        <div className="p-5 sm:p-6 border-b border-[var(--border-subtle)]">
          <div className="text-caption text-[var(--text-tertiary)] mb-2">
            {t('workflowQueue.detail.narrative', { count: (a.narrative_body ?? '').length })}
          </div>
          <p className="type-body text-[var(--text-primary)] whitespace-pre-wrap max-h-[280px] overflow-y-auto max-w-[70ch]">
            {a.narrative_body || (
              <span className="text-[var(--text-tertiary)]">{t('workflowQueue.detail.noNarrative')}</span>
            )}
          </p>
        </div>
      ) : (
        <ValueHeadline a={a} />
      )}
      <Checks a={a} flags={flags} />
    </section>
  )
}

function ValueHeadline({ a }: { a: QuestionAssignment }) {
  const { t } = useTranslation()
  const f = useFmt()
  const prior = usePriorValue(a.questionId).data
  const current = a.value ?? null
  const delta = yoy(current, prior)
  const large = delta != null && Math.abs(delta) > VARIANCE_LIMIT
  return (
    <div className="p-5 sm:p-6 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)]">
      <div className="min-w-0">
        <div className="text-caption text-[var(--text-tertiary)]">{t('workflowQueue.detail.value')}</div>
        <div className="mt-1 flex items-baseline gap-2 flex-wrap">
          <span className="type-display type-figure text-[var(--text-primary)] tabular-nums break-all">
            {current != null ? f.exact(current) : '—'}
          </span>
          {a.unit && <span className="type-body font-medium text-[var(--text-secondary)]">{f.unit(a.unit)}</span>}
        </div>
      </div>
      {prior && (
        <div className="text-right">
          {delta != null && (
            <span
              className={`inline-flex h-6 items-center rounded-[var(--radius-sm)] px-2 text-small font-medium tabular-nums ${large ? 'bg-[var(--status-warning-soft)] text-[var(--status-warning)]' : 'bg-[var(--bg-secondary)] text-[var(--text-primary)]'}`}
            >
              {f.delta(delta, { percent: true })}
            </span>
          )}
          <div className="mt-1 text-caption text-[var(--text-tertiary)] whitespace-nowrap">
            {t('workflowQueue.detail.vsPrior', { year: prior.year, value: f.number(prior.value) })}
          </div>
        </div>
      )}
    </div>
  )
}

type CheckTone = 'danger' | 'warning' | 'info' | 'ok'
const ICON = { danger: AlertOctagon, warning: AlertTriangle, info: Info, ok: CheckCircle2 }
const COLOR: Record<CheckTone, string> = {
  danger: 'var(--status-danger)',
  warning: 'var(--status-warning)',
  info: 'var(--text-tertiary)',
  ok: 'var(--status-success)',
}

/** Anomaly-scan findings + year-on-year and unit checks, in one list. */
function Checks({ a, flags }: { a: QuestionAssignment; flags: Anomaly[] }) {
  const { t } = useTranslation()
  const f = useFmt()
  const priorQ = usePriorValue(a.questionId)
  const prior = priorQ.data
  const items: Array<{ tone: CheckTone; title: string; body?: string }> = flags.map((x) => ({
    tone: x.severity === 'critical' ? 'danger' : x.severity === 'warn' ? 'warning' : 'info',
    title: x.headline,
    body: x.detail,
  }))
  if (a.response_type !== 'narrative' && a.value != null && !priorQ.isPending) {
    const delta = yoy(a.value, prior)
    if (prior && delta != null && Math.abs(delta) > VARIANCE_LIMIT) {
      items.push({
        tone: 'warning',
        title: t('workflowQueue.variance.large', {
          delta: f.delta(delta, { percent: true }),
          year: prior.year,
          prior: f.number(prior.value),
        }),
      })
    } else if (prior && delta != null) {
      items.push({
        tone: 'ok',
        title: t('workflowQueue.variance.normal', { delta: f.delta(delta, { percent: true }), year: prior.year }),
      })
    } else if (!prior) {
      items.push({ tone: 'info', title: t('workflowQueue.variance.noPrior') })
    }
    if (!a.unit?.trim()) items.push({ tone: 'warning', title: t('workflowQueue.variance.noUnit') })
  }
  if (!items.length) return null
  return (
    <div className="px-5 py-4 sm:px-6">
      <h3 className="text-caption text-[var(--text-tertiary)] mb-2">{t('workflowQueue.variance.title')}</h3>
      <ul className="space-y-2">
        {items.map((it, i) => {
          const Icon = ICON[it.tone]
          return (
            <li key={i} className="flex items-start gap-2.5">
              <Icon className="w-4 h-4 mt-0.5 flex-shrink-0" style={{ color: COLOR[it.tone] }} aria-hidden />
              <div className="min-w-0">
                <div className="text-small text-[var(--text-primary)]">{it.title}</div>
                {it.body && <div className="text-caption text-[var(--text-tertiary)] mt-0.5">{it.body}</div>}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
