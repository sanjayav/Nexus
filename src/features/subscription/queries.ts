import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../lib/session'
import { billing, type BillingViewDto, type FullPlatformRequestBody } from './api'

export const billingKeys = {
  all: ['billing'] as const,
  view: () => ['billing', 'view'] as const,
}

/** The organisation's trial, any open request and whether this user may request. */
export function useBilling() {
  return useQuery({ queryKey: billingKeys.view(), queryFn: ({ signal }) => billing.view(signal) })
}

/**
 * Request the full platform. On success the view shows the open request at
 * once and the session is refreshed so the trial banner reads "requested".
 */
export function useRequestFullPlatform() {
  const qc = useQueryClient()
  const { refreshUser } = useAuth()
  return useMutation({
    mutationFn: (body: FullPlatformRequestBody) => billing.requestFullPlatform(body),
    onSuccess: (res) => {
      qc.setQueryData<BillingViewDto>(billingKeys.view(), (prev) =>
        prev
          ? {
              ...prev,
              openRequest: res.request ?? prev.openRequest,
              subscription: res.subscription ?? prev.subscription,
            }
          : prev,
      )
      void refreshUser()
      return qc.invalidateQueries({ queryKey: billingKeys.all })
    },
    onError: () => qc.invalidateQueries({ queryKey: billingKeys.all }),
  })
}
