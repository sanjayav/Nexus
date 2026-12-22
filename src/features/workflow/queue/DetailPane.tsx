import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { Building2, Calendar, ChevronDown, LineChart, Quote, User } from 'lucide-react'
import type { Anomaly } from '../../../lib/api/anomalies'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import { itemLabel } from '../../../lib/itemLabel'
import { getFramework } from '../../../lib/frameworks'
import { useFmt } from '../../../lib/fmt'
import CommentThread from '../../../components/CommentThread'
import { HistoricalReferencePanel } from '../../../components/value-entry/HistoricalReferencePanel'
import { Badge, StatusPill } from '../../../ui'
import { collapseMotion, dur, ease } from '../../../ui/motion'
import FigurePanel from './FigurePanel'
import FourEyes from './FourEyes'
import type { QueueKind } from './kinds'

/** Everything needed to decide one item: identity, the figure and its checks, the four-eyes chain, the note, history, discussion. */
export default function DetailPane({
  a,
  kind,
  flags,
  entity,
}: {
  a: QuestionAssignment
  kind: QueueKind
  flags: Anomaly[]
  entity: string
}) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const fw = getFramework(a.framework_id)
  const [showHistory, setShowHistory] = useState(false)
  const overdue = !!a.due_date && new Date(a.due_date + 'T23:59:59') < new Date()
  const narrative = a.response_type === 'narrative'

  return (
    <article className="space-y-4">
      <header className="pb-1">
        <div className="flex items-center gap-2 flex-wrap mb-2">
          {fw && <Badge variant="outline">{fw.code}</Badge>}
          <span className="font-mono text-small font-medium text-[var(--text-secondary)]">{a.gri_code}</span>
          <StatusPill status={a.status} size="sm" />
        </div>
        <h2 className="type-h2 text-[var(--text-primary)] text-balance">{itemLabel(a, i18n.language)}</h2>
        <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-small">
          <Meta icon={Building2} label={t('workflowQueue.detail.entity')} value={entity} />
          <Meta icon={User} label={t('workflowQueue.detail.submittedBy')} value={a.assigneeName} />
          <Meta
            icon={Calendar}
            label={t('workflowQueue.detail.due')}
            value={
              a.due_date
                ? overdue
                  ? t('workflowQueue.detail.dueOverdue', { date: f.date(a.due_date) })
                  : f.date(a.due_date)
                : t('workflowQueue.detail.noDue')
            }
            tone={overdue ? 'danger' : undefined}
          />
          {a.owningDepartment && (
            <Meta icon={Building2} label={t('workflowQueue.detail.department')} value={a.owningDepartment} />
          )}
        </dl>
      </header>

      <FigurePanel a={a} flags={flags} />
      <FourEyes a={a} kind={kind} />

      {a.comment && (
        <section className="flex gap-3 p-4 rounded-[var(--radius-xl)] bg-[var(--bg-secondary)]">
          <Quote className="w-4 h-4 mt-0.5 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
          <div className="min-w-0">
            <div className="text-caption text-[var(--text-tertiary)]">{t('workflowQueue.detail.note')}</div>
            <p className="text-small text-[var(--text-primary)] mt-0.5 whitespace-pre-wrap">{a.comment}</p>
          </div>
        </section>
      )}

      {!narrative && (
        <section className="surface-paper overflow-hidden">
          <button
            type="button"
            onClick={() => setShowHistory((s) => !s)}
            aria-expanded={showHistory}
            className="w-full h-12 px-5 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-hover)] transition-colors duration-micro focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--border-focus)]"
          >
            <span className="inline-flex items-center gap-2 text-small font-medium text-[var(--text-primary)]">
              <LineChart className="w-4 h-4 text-[var(--text-tertiary)]" aria-hidden />
              {showHistory ? t('workflowQueue.detail.hideTrend') : t('workflowQueue.detail.showTrend')}
            </span>
            <motion.span
              animate={{ rotate: showHistory ? 180 : 0 }}
              transition={{ duration: dur.fast, ease: ease.out }}
              className="text-[var(--text-tertiary)]"
            >
              <ChevronDown className="w-4 h-4" aria-hidden />
            </motion.span>
          </button>
          <AnimatePresence initial={false}>
            {showHistory && (
              <motion.div {...collapseMotion} className="overflow-hidden border-t border-[var(--border-subtle)]">
                <HistoricalReferencePanel
                  questionnaire_item_id={a.questionId}
                  entity_id={a.entityId}
                  currentValue={a.value ?? null}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}

      <CommentThread assignmentId={a.id} />
    </article>
  )
}

function Meta({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: typeof User
  label: string
  value: string
  tone?: 'danger'
}) {
  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <Icon className="w-3.5 h-3.5 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
      <dt className="sr-only">{label}</dt>
      <dd
        className={`truncate whitespace-nowrap ${tone === 'danger' ? 'text-[var(--status-danger)] font-medium' : 'text-[var(--text-secondary)]'}`}
      >
        {value}
      </dd>
    </div>
  )
}
