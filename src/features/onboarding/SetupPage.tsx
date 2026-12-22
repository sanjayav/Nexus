import { useCallback, useMemo, type ComponentType } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader, StateBoundary, Skeleton, SkeletonCard } from '../../ui'
import type { SetupStepKey } from '../../lib/api/tenancy'
import useSetupChecklist, { SETUP_STEP_ORDER, isSetupStep } from './useSetupChecklist'
import { startTour } from './tour'
import SetupHero from './components/SetupHero'
import SetupStepper from './components/SetupStepper'
import ProfileStep from './steps/ProfileStep'
import EntitiesStep from './steps/EntitiesStep'
import PeriodStep from './steps/PeriodStep'
import RolesStep from './steps/RolesStep'
import InviteStep from './steps/InviteStep'
import AssignStep from './steps/AssignStep'
import KickoffStep from './steps/KickoffStep'
import type { StepProps } from './steps/types'

const STEP_COMPONENT: Record<SetupStepKey, ComponentType<StepProps>> = {
  profile: ProfileStep,
  entities: EntitiesStep,
  period: PeriodStep,
  roles: RolesStep,
  invite: InviteStep,
  assign: AssignStep,
  kickoff: KickoffStep,
}

const GRID = 'grid grid-cols-1 gap-6 lg:grid-cols-[248px_minmax(0,1fr)] lg:gap-8'

/**
 * /setup — the ONE tenant setup flow (组织开通): profile → structure → period
 * and frameworks → roles → invite → assign → kickoff. Each step's state comes
 * from the server (server/setup/state.ts); the URL keeps the step (?step=) so a
 * refresh resumes in place. Steps can be revisited in any order; kickoff is
 * gated on the six before it.
 */
export default function SetupPage() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const { state, error, loading, refresh } = useSetupChecklist()
  const raw = params.get('step')
  const firstOpen = state?.steps.find((s) => !s.done)?.key ?? 'kickoff'
  const current: SetupStepKey = isSetupStep(raw) ? raw : firstOpen
  const idx = SETUP_STEP_ORDER.indexOf(current)

  const goTo = useCallback(
    (key: SetupStepKey) => {
      setParams((p) => {
        const n = new URLSearchParams(p)
        n.set('step', key)
        return n
      })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    [setParams],
  )

  const onSaved = useCallback(
    (advance?: boolean) => {
      if (advance) goTo(SETUP_STEP_ORDER[Math.min(idx + 1, SETUP_STEP_ORDER.length - 1)])
    },
    [goTo, idx],
  )

  const steps = useMemo(
    () => SETUP_STEP_ORDER.map((k) => ({ key: k, done: Boolean(state?.steps.find((s) => s.key === k)?.done) })),
    [state],
  )
  const Step = STEP_COMPONENT[current]

  return (
    <div>
      <PageHeader title={t('setup.title')} description={t('setup.description')} />
      <StateBoundary
        loading={loading}
        error={error}
        onRetry={refresh}
        skeleton={
          <div className="space-y-8">
            <Skeleton className="h-[120px] w-full" rounded="lg" />
            <div className={GRID}>
              <SkeletonCard />
              <SkeletonCard />
            </div>
          </div>
        }
        errorState={{ title: t('setup.errors.load') }}
      >
        {() =>
          state && (
            <div className="space-y-8">
              <SetupHero state={state} current={current} onGo={goTo} onTour={startTour} />
              <div className={GRID}>
                <SetupStepper steps={steps} current={current} onSelect={goTo} />
                <Step
                  key={current}
                  state={state}
                  index={idx}
                  total={SETUP_STEP_ORDER.length}
                  onSaved={onSaved}
                  onBack={idx > 0 ? () => goTo(SETUP_STEP_ORDER[idx - 1]) : undefined}
                  goTo={goTo}
                />
              </div>
            </div>
          )
        }
      </StateBoundary>
    </div>
  )
}
