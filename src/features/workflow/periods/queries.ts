/**
 * Reporting periods — mutations over the shared periods cache
 * (usePeriods in src/lib/queries). A period write can change the active
 * reporting year too, so both keys are invalidated.
 */
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { orgApi, type ReportingPeriod } from '../../../lib/api/org'
import { queryKeys } from '../../../lib/queries'
import type { PeriodStatus } from './lifecycle'

export type NewPeriodInput = Pick<ReportingPeriod, 'framework_id' | 'year' | 'label'> &
  Partial<Pick<ReportingPeriod, 'start_date' | 'end_date' | 'submission_deadline' | 'data_cutoff' | 'notes'>>

function refreshPeriods(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: queryKeys.org.periods() }),
    qc.invalidateQueries({ queryKey: queryKeys.org.reportingYear() }),
  ])
}

export function useTransitionPeriod() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: PeriodStatus }) => orgApi.transitionPeriod(id, status),
    onSuccess: () => refreshPeriods(qc),
  })
}

export function useCreatePeriod() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: NewPeriodInput) => orgApi.createPeriod(input),
    onSuccess: () => refreshPeriods(qc),
  })
}
