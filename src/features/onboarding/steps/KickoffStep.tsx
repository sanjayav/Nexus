import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, Circle, Rocket } from 'lucide-react'
import { Button, notify, useConfirm } from '../../../ui'
import { errorCode } from '../../../lib/http/client'
import { useFmt } from '../../../lib/fmt'
import { useKickoff } from '../queries'
import StepFrame from '../../../components/StepFrame'
import type { StepProps } from './types'

/**
 * Step 7 — 启动填报: the kickoff gate. Every earlier step must be done (the
 * server re-checks); starting opens the year's periods and sends each
 * contributor one to-do summary with their earliest deadline.
 */
export default function KickoffStep({ state, index, total, onSaved, onBack, goTo }: StepProps) {
  const { t } = useTranslation()
  const f = useFmt()
  const confirm = useConfirm()
  const kickoff = useKickoff()
  const [error, setError] = useState<string | null>(null)
  const gates = state.steps.filter((s) => s.key !== 'kickoff')
  const assign = state.steps.find((s) => s.key === 'assign')
  const entities = state.steps.find((s) => s.key === 'entities')
  const invite = state.steps.find((s) => s.key === 'invite')
  const started = Boolean(state.kickoffAt)

  async function start() {
    const ok = await confirm({
      title: t('setup.kickoff.confirmTitle', { year: state.year }),
      description: t('setup.kickoff.confirmBody'),
      confirmLabel: t('setup.kickoff.confirm'),
      icon: <Rocket className="h-5 w-5" aria-hidden />,
    })
    if (!ok) return
    setError(null)
    try {
      const next = await kickoff.mutateAsync()
      notify.success(t('setup.kickoff.done', { year: next.kickoffYear ?? state.year }))
      onSaved()
    } catch (e) {
      setError(errorCode(e) === 'gates' ? t('setup.kickoff.blocked') : t('setup.errors.save'))
    }
  }

  return (
    <StepFrame
      index={index}
      total={total}
      title={t('setup.steps.kickoff.title')}
      description={t('setup.steps.kickoff.description')}
      onBack={onBack}
      error={error}
      blockedReason={started || state.readyForKickoff ? null : t('setup.kickoff.blocked')}
      primary={
        started
          ? undefined
          : {
              label: t('setup.kickoff.confirm'),
              onClick: () => void start(),
              loading: kickoff.isPending,
              disabled: !state.readyForKickoff,
              testId: 'setup-kickoff',
            }
      }
    >
      {started && state.kickoffAt && (
        <p className="mb-3 text-small font-medium text-[var(--text-primary)]">
          {t('setup.kickoff.doneOn', { date: f.date(state.kickoffAt) })}
        </p>
      )}
      <p className="text-small text-[var(--text-secondary)]">
        {t('setup.kickoff.summary', {
          units: entities?.counts?.entities ?? 0,
          indicators: assign?.counts?.total ?? 0,
          people: (invite?.counts?.pending ?? 0) + (invite?.counts?.accepted ?? 0),
        })}
      </p>
      <h3 className="type-h3 mt-5 text-[var(--text-primary)]">{t('setup.kickoff.gates')}</h3>
      <ul className="mt-2.5 divide-y divide-[var(--border-subtle)] rounded-[var(--radius-lg)] border border-[var(--border-subtle)]">
        {gates.map((g) => (
          <li key={g.key} className="flex items-center gap-3 px-3 py-2.5">
            {g.done ? (
              <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-[var(--status-success)]" aria-hidden />
            ) : (
              <Circle className="h-4 w-4 flex-shrink-0 text-[var(--text-quaternary)]" aria-hidden />
            )}
            <span className="min-w-0 flex-1">
              <span className="block text-small text-[var(--text-primary)]">{t(`setup.steps.${g.key}.title`)}</span>
              {!g.done && g.missing.length > 0 && (
                <span className="block text-caption text-[var(--text-tertiary)]">
                  {g.missing.map((m) => t(`setup.missing.${g.key}.${m}`)).join(' · ')}
                </span>
              )}
            </span>
            <span className="sr-only">{g.done ? t('setup.state.done') : t('setup.state.todo')}</span>
            {!g.done && (
              <Button size="sm" variant="ghost" onClick={() => goTo(g.key)}>
                {t('setup.kickoff.fix')}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </StepFrame>
  )
}
