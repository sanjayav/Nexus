import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { ArrowRight } from 'lucide-react'
import { useFmt } from '../../../lib/fmt'
import { useCanOpen } from '../../../lib/routeAccess'
import { NumberTicker, SplitBar, StatusPill } from '../../../ui'
import { stagger } from '../../../ui/motion'
import { STAGES, STAGE_COLOR, type HubModel, type HubStage } from './model'

const QUEUE: Partial<Record<HubStage, string>> = { submitted: '/workflow/review', reviewed: '/workflow/approval' }

/**
 * The hub's lead: one hero figure (share approved), the whole cycle as one
 * proportion bar in pipeline order, and a ledger that names each stage with
 * its count and share — the ledger is the bar's legend, so no number repeats.
 * The two waiting stages link into their queues when the user may open them.
 */
export default function HubLead({ model }: { model: HubModel }) {
  const { t } = useTranslation()
  const f = useFmt()
  const can = useCanOpen()
  const share = (n: number) => (model.total > 0 ? (n / model.total) * 100 : 0)
  const label = (s: HubStage) => t(`workflowPage.stage.${s}`)

  return (
    <section aria-labelledby="hub-lead" className="border-y border-[var(--border-default)]">
      <div className="py-5">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <div className="min-w-0">
            <h2 id="hub-lead" className="text-caption text-[var(--text-tertiary)]">
              {t('workflowPage.approvedShare')}
            </h2>
            <NumberTicker
              value={Math.round(model.approvedPct)}
              format="percent"
              className="type-display type-figure mt-1 block text-[var(--text-primary)]"
            />
            <p className="mt-1 max-w-[60ch] text-pretty text-body text-[var(--text-secondary)]">
              {t('workflowPage.approvedSentence', { count: model.counts.approved, total: model.total })}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {model.overdue > 0 && (
              <StatusPill tone="danger" dot>
                {t('workflowPage.overdueCount', { count: model.overdue })}
              </StatusPill>
            )}
            {model.counts.returned > 0 && (
              <StatusPill tone="danger">{t('workflowPage.returnedCount', { count: model.counts.returned })}</StatusPill>
            )}
            {model.overdue === 0 && model.counts.returned === 0 && (
              <StatusPill tone="success">{t('workflowPage.onTrack')}</StatusPill>
            )}
          </div>
        </div>

        <SplitBar
          className="mt-5"
          height={12}
          total={model.total}
          aria-label={STAGES.map((s) => `${label(s)} ${f.number(model.counts[s])}`).join(', ')}
          segments={STAGES.map((s) => ({ id: s, value: model.counts[s], color: STAGE_COLOR[s] }))}
        />
      </div>

      <motion.ol
        {...stagger.container()}
        aria-label={t('workflowPage.stagesAria')}
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-[var(--border-subtle)] border-t border-[var(--border-subtle)]"
      >
        {STAGES.map((s) => {
          const to = QUEUE[s]
          const open = to && can(to) ? to : null
          return (
            <motion.li key={s} {...stagger.item} className="min-w-0 bg-[var(--bg-panel)] px-4 py-3">
              <span className="flex items-center gap-1.5 text-caption text-[var(--text-tertiary)] min-w-0">
                <span
                  className="w-2 h-2 rounded-full flex-shrink-0"
                  style={{ background: STAGE_COLOR[s] }}
                  aria-hidden
                />
                <span className="truncate">{label(s)}</span>
              </span>
              <span className="mt-1.5 flex items-baseline gap-2">
                <span className="type-figure text-[var(--text-primary)]">{f.number(model.counts[s])}</span>
                <span className="text-caption tabular-nums text-[var(--text-tertiary)]">
                  {f.percent(share(model.counts[s]))}
                </span>
              </span>
              {open && model.counts[s] > 0 && (
                <Link
                  to={open}
                  className="mt-1 inline-flex items-center gap-1 text-caption text-[var(--text-link)] hover:underline underline-offset-4"
                >
                  {t('workflowPage.openQueue')} <ArrowRight className="h-3 w-3" aria-hidden />
                </Link>
              )}
            </motion.li>
          )
        })}
      </motion.ol>
    </section>
  )
}
