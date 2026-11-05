import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'
import { PageHeader, StateBoundary, SkeletonCard } from '../../ui'
import type { SetupChecklistState, SetupStepKey } from '../../lib/api'
import useSetupChecklist, { SETUP_STEP_ORDER, publishSetupState } from './useSetupChecklist'
import ProfileStep from './steps/ProfileStep'
import EntitiesStep from './steps/EntitiesStep'
import PeriodStep from './steps/PeriodStep'
import RolesStep from './steps/RolesStep'
import InviteStep from './steps/InviteStep'
import AssignStep from './steps/AssignStep'
import KickoffStep from './steps/KickoffStep'
import type { StepProps } from './steps/types'

const STEP_COMPONENT: Record<SetupStepKey, (p: StepProps) => JSX.Element> = {
  profile: ProfileStep, entities: EntitiesStep, period: PeriodStep, roles: RolesStep,
  invite: InviteStep, assign: AssignStep, kickoff: KickoffStep,
}

/**
 * /setup — the ONE tenant setup flow (组织开通): profile → structure → period
 * and frameworks → roles → invite → assign → kickoff. Each step's state comes
 * from the server (api/_setup.ts); the URL keeps the step (?step=) so a
 * refresh resumes in place. Steps can be revisited in any order; kickoff is
 * gated on the six before it.
 */
export default function SetupPage() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const { state, error, loading, refresh } = useSetupChecklist()
  const raw = params.get('step') as SetupStepKey | null
  const firstOpen = state?.steps.find(s => !s.done)?.key ?? 'kickoff'
  const current: SetupStepKey = raw && SETUP_STEP_ORDER.includes(raw) ? raw : firstOpen

  const goTo = useCallback((key: SetupStepKey) => {
    setParams(p => { const n = new URLSearchParams(p); n.set('step', key); return n })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [setParams])

  const idx = SETUP_STEP_ORDER.indexOf(current)
  const onSaved = useCallback((next: SetupChecklistState, advance?: boolean) => {
    publishSetupState(next)
    if (advance) goTo(SETUP_STEP_ORDER[Math.min(idx + 1, SETUP_STEP_ORDER.length - 1)])
  }, [goTo, idx])
  const reload = useCallback(async () => { refresh() }, [refresh])

  const Step = STEP_COMPONENT[current]
  const steps = useMemo(() => SETUP_STEP_ORDER.map(k => ({ key: k, done: !!state?.steps.find(s => s.key === k)?.done })), [state])

  return (
    <div className="page-container">
      <PageHeader
        title={t('setup.title')}
        description={t('setup.description')}
        actions={state ? <span className="text-small font-medium tabular-nums text-[var(--text-secondary)]" data-testid="setup-progress">{t('setup.progress', { completed: state.completed, total: state.total })}</span> : undefined}
      />
      <StateBoundary
        loading={loading}
        error={error}
        onRetry={refresh}
        skeleton={<div className="grid grid-cols-1 gap-6 lg:grid-cols-[260px_minmax(0,1fr)]"><SkeletonCard /><SkeletonCard /></div>}
        errorState={{ title: t('setup.errors.load') }}
      >
        {() => state && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
            <nav aria-label={t('setup.stepsNav')} className="lg:sticky lg:top-4 lg:self-start">
              <ol className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
                {steps.map((s, i) => {
                  const active = s.key === current
                  return (
                    <li key={s.key} className="flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => goTo(s.key)}
                        aria-current={active ? 'step' : undefined}
                        className={`flex w-full items-center gap-2.5 rounded-[var(--radius-md)] px-2.5 py-2 text-left transition-colors ${active ? 'bg-[var(--bg-secondary)] ring-1 ring-[var(--border-default)]' : 'hover:bg-[var(--bg-hover)]'}`}
                      >
                        <span aria-hidden className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-caption font-semibold ${s.done ? 'bg-[var(--color-brand)] text-white' : active ? 'border-2 border-[var(--color-brand)] text-[var(--color-brand)]' : 'border border-[var(--border-strong)] text-[var(--text-tertiary)]'}`}>
                          {s.done ? <Check className="h-3.5 w-3.5" /> : i + 1}
                        </span>
                        <span className="min-w-0">
                          <span className={`block whitespace-nowrap text-small ${active ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}`}>{t(`setup.steps.${s.key}.title`)}</span>
                          <span className="hidden text-caption text-[var(--text-tertiary)] lg:block">{s.done ? t('setup.state.done') : t('setup.state.todo')}</span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </nav>
            <Step
              key={current}
              state={state}
              index={idx}
              total={SETUP_STEP_ORDER.length}
              onSaved={onSaved}
              onBack={idx > 0 ? () => goTo(SETUP_STEP_ORDER[idx - 1]) : undefined}
              goTo={goTo}
              refresh={reload}
            />
          </div>
        )}
      </StateBoundary>
    </div>
  )
}
