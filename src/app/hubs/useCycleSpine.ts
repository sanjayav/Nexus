import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useFmt } from '../../lib/fmt'
import { cycleSpine, type Spine } from '../../lib/journey'
import { useCanOpen } from '../../lib/routeAccess'
import { nextAction } from '../../features/home/model'
import { useHome } from '../../lib/queries'

/**
 * The cycle spine for the signed-in user: where the open reporting cycle
 * stands and which stage holds the user's own next step. Both come from the
 * persona-home payload and the home's next-action model, so the shell and My
 * Day cannot disagree. Read-only (one cached GET).
 */
export function useCycleSpine(): Spine {
  const { t } = useTranslation()
  const f = useFmt()
  const can = useCanOpen()
  const { data } = useHome()
  return useMemo(() => cycleSpine(data, data ? (nextAction(data, can, t, f)?.stage ?? null) : null), [data, can, t, f])
}
