import { useTranslation } from 'react-i18next'
import { AlertTriangle, Check, FileText, Paperclip, Plug, ShieldCheck } from 'lucide-react'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import { useFmt } from '../../../lib/fmt'
import type { QueueKind } from './kinds'

interface Step {
  key: 'prepared' | 'reviewed' | 'approved'
  who: string
  when?: string
  state: 'done' | 'you' | 'next'
}

/**
 * The four-eyes chain for this figure: who prepared it, who reviews, who
 * approves — and where "you" sit. Plus the evidence it rests on.
 */
export default function FourEyes({ a, kind }: { a: QuestionAssignment; kind: QueueKind }) {
  const { t } = useTranslation()
  const f = useFmt()
  const you = t('workflowQueue.fourEyes.you')
  const anyone = t('workflowQueue.detail.anyoneInScope')
  const mode = a.used_mode
    ? t(`workflowQueue.mode.${a.used_mode}`, { defaultValue: a.used_mode })
    : t('workflowQueue.lineage.unknownMode')
  const steps: Step[] = [
    { key: 'prepared', who: a.assigneeName, when: a.submitted_at ?? a.last_updated ?? undefined, state: 'done' },
    kind === 'review'
      ? { key: 'reviewed', who: you, state: 'you' }
      : { key: 'reviewed', who: a.reviewerName ?? anyone, when: a.reviewed_at ?? undefined, state: 'done' },
    kind === 'approval'
      ? { key: 'approved', who: you, state: 'you' }
      : { key: 'approved', who: a.approverName ?? anyone, state: 'next' },
  ]
  const evidence = a.evidence_ids ?? []

  return (
    <section className="surface-paper p-5 sm:p-6" aria-labelledby={`four-eyes-${a.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h3 id={`four-eyes-${a.id}`} className="type-h3 text-[var(--text-primary)] inline-flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[var(--color-brand)]" aria-hidden />
          {t('workflowQueue.fourEyes.title')}
        </h3>
        <span className="text-caption text-[var(--text-tertiary)]">{t(`workflowQueue.fourEyes.position_${kind}`)}</span>
      </div>

      <ol className="grid grid-cols-3 gap-2" data-testid="four-eyes">
        {steps.map((s, i) => (
          <li key={s.key} className="relative min-w-0" data-state={s.state}>
            <div className="flex items-center gap-2">
              <span
                className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border ${
                  s.state === 'done'
                    ? 'border-transparent bg-[var(--status-success-soft)] text-[var(--status-success)]'
                    : s.state === 'you'
                      ? 'border-[var(--color-signal)] bg-[var(--bg-primary)] text-[var(--color-brand)] shadow-[0_0_0_3px_var(--color-brand-soft)]'
                      : 'border-dashed border-[var(--border-strong)] bg-[var(--bg-primary)] text-[var(--text-quaternary)]'
                }`}
                aria-hidden
              >
                {s.state === 'done' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <span className="text-caption tabular-nums">{i + 1}</span>
                )}
              </span>
              {i < steps.length - 1 && (
                <span
                  className={`h-px flex-1 ${s.state === 'done' ? 'bg-[var(--status-success-line)]' : 'bg-[var(--border-default)]'}`}
                  aria-hidden
                />
              )}
            </div>
            <div className="mt-2 pr-2">
              <div className="text-caption text-[var(--text-tertiary)]">
                {t(`workflowQueue.fourEyes.step.${s.key}`)}
              </div>
              <div
                className={`text-small truncate ${s.state === 'you' ? 'font-medium text-[var(--color-brand)]' : s.state === 'done' ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}`}
                title={s.who}
              >
                {s.who}
              </div>
              {s.when && <div className="text-caption text-[var(--text-tertiary)]">{f.relative(s.when)}</div>}
            </div>
          </li>
        ))}
      </ol>

      <p className="mt-4 text-caption text-[var(--text-tertiary)]">
        {t('workflowQueue.lineage.assigned', { by: a.assigned_by })} · {f.date(a.assigned_at)} ·{' '}
        {t('workflowQueue.lineage.enteredVia', { mode })}
      </p>

      <div className="mt-5 pt-5 border-t border-[var(--border-subtle)]">
        <h3 className="text-caption text-[var(--text-tertiary)] mb-2">
          {t('workflowQueue.detail.evidence', { count: evidence.length })}
        </h3>
        {evidence.length === 0 ? (
          <p className="text-small text-[var(--status-warning)] inline-flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden />
            {t('workflowQueue.detail.noEvidence')}
          </p>
        ) : (
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {evidence.map((e) => {
              const connector = e.startsWith('connector:')
              const Icon = connector ? Plug : e.startsWith('ev_') ? Paperclip : FileText
              const name = connector ? e.split(':')[1] : e.replace(/^ev_/, '')
              return (
                <li
                  key={e}
                  className="flex items-center gap-2 h-9 px-3 rounded-[var(--radius-md)] bg-[var(--bg-secondary)] min-w-0"
                >
                  <Icon className="w-3.5 h-3.5 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
                  <span className="text-caption text-[var(--text-tertiary)] flex-shrink-0">
                    {connector ? t('workflowQueue.detail.connector') : t('workflowQueue.detail.file')}
                  </span>
                  <span className="text-small font-mono text-[var(--text-primary)] truncate">{name}</span>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}
