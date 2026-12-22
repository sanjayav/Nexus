import { useTranslation } from 'react-i18next'
import { notify } from '../../../ui'
import { errorMessage } from '../../../lib/http/client'
import { useFmt } from '../../../lib/fmt'
import type { TenantTrialFacts } from '../api'
import { useConvertToFull, useExtendTrial } from '../queries'
import TrialBadge from './TrialBadge'
import ConvertForm from './ConvertForm'
import ExtendTrialForm from './ExtendTrialForm'

/**
 * The tenant sheet's trial section (trial organisations only): dates and
 * state, extend the trial, or convert straight to the full platform — also
 * for organisations that never sent a request.
 */
export default function TenantTrial({
  id,
  name,
  plan,
  facts,
}: {
  id: string
  name: string
  plan: string
  facts: TenantTrialFacts
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const extend = useExtendTrial()
  const convert = useConvertToFull()
  if (plan !== 'trial') return null
  return (
    <section aria-labelledby="t-trial" className="space-y-4" data-testid="tenant-trial">
      <div>
        <h3 id="t-trial" className="type-h3 text-[var(--text-primary)]">
          {t('console.trial.title')}
        </h3>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-small text-[var(--text-secondary)]">
          <TrialBadge facts={facts} plan={plan} />
          {facts.trialEndsAt && (
            <span>
              {t('console.requests.trialRange', {
                start: f.date(facts.trialStartedAt),
                end: f.date(facts.trialEndsAt),
              })}
            </span>
          )}
          {facts.upgradeRequested && <span>· {t('console.trial.requestOpen')}</span>}
        </div>
      </div>
      {facts.trialEndsAt && (
        <div>
          <p className="mb-2 text-small font-medium text-[var(--text-primary)]">{t('console.extend.title')}</p>
          <ExtendTrialForm
            busy={extend.isPending}
            onExtend={(v) =>
              extend.mutate(
                { id, ...v },
                {
                  onSuccess: () => notify.success(t('console.extend.done', { count: v.days })),
                  onError: (e) => notify.error(t('console.detail.failed'), { description: errorMessage(e) }),
                },
              )
            }
          />
        </div>
      )}
      <div>
        <p className="mb-1 text-small font-medium text-[var(--text-primary)]">{t('console.convert.title')}</p>
        <p className="mb-3 text-caption text-[var(--text-tertiary)]">{t('console.convert.body')}</p>
        <ConvertForm
          busy={convert.isPending}
          submitLabel={t('console.convert.submit')}
          onConvert={(v) =>
            convert.mutate(
              { id, plan: v.plan, seats: v.seats },
              {
                onSuccess: (r) =>
                  notify.success(
                    t('console.requests.converted', { org: name }),
                    r.clientEmailed ? undefined : { description: t('console.requests.notEmailed') },
                  ),
                onError: (e) => notify.error(t('console.detail.failed'), { description: errorMessage(e) }),
              },
            )
          }
        />
      </div>
    </section>
  )
}
