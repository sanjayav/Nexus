import { useTranslation } from 'react-i18next'
import type { ReportingPeriod } from '../../../lib/api/org'
import { errorMessage } from '../../../lib/http/client'
import { notify, useConfirm } from '../../../ui'
import type { PeriodStatus } from './lifecycle'
import { useTransitionPeriod } from './queries'

/**
 * Moves a period to its next stage. Locking, publishing and archiving ask
 * first; publishing is irreversible, so it also asks for the period label.
 */
export function usePeriodActions() {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const mutation = useTransitionPeriod()

  const ask = (p: ReportingPeriod, status: PeriodStatus): Promise<boolean> => {
    switch (status) {
      case 'locked':
        return confirm({
          title: t('periods.confirm.lockTitle', { label: p.label }),
          description: t('periods.confirm.lockBody'),
          confirmLabel: t('periods.actions.lock'),
        })
      case 'published':
        return confirm({
          title: t('periods.confirm.publishTitle', { label: p.label }),
          description: t('periods.confirm.publishBody'),
          confirmLabel: t('periods.actions.publish'),
          tone: 'destructive',
          requireText: p.label,
        })
      case 'archived':
        return confirm({
          title: t('periods.confirm.archiveTitle', { label: p.label }),
          description: t('periods.confirm.archiveBody'),
          confirmLabel: t('periods.actions.archive'),
        })
      case 'setup':
      case 'active':
        return Promise.resolve(true)
    }
  }

  const transition = async (p: ReportingPeriod, status: PeriodStatus) => {
    if (!(await ask(p, status))) return
    try {
      await mutation.mutateAsync({ id: p.id, status })
      notify.success(t(`periods.toast.${status}`, { label: p.label }))
    } catch (e) {
      notify.error(t('periods.alerts.transitionFailed', { message: errorMessage(e) }))
    }
  }

  const busyId = mutation.isPending ? mutation.variables.id : null
  return { transition, busyId }
}
