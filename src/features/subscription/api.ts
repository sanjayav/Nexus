/** /api/billing — the organisation's trial and its request for the full platform. No prices cross this boundary. */
import { request } from '../../lib/http/client'
import type {
  BillingViewDto,
  FullPlatformRequestBody,
  FullPlatformRequestedDto,
} from '../../../shared/contracts/billing'

export type {
  BillingViewDto,
  FullPlatformRequestBody,
  FullPlatformRequestedDto,
  SubscriptionDto,
  UpgradeRequestDto,
} from '../../../shared/contracts/billing'

export const billing = {
  view: (signal?: AbortSignal) => request<BillingViewDto>('/billing', { signal }),
  requestFullPlatform: (body: FullPlatformRequestBody) =>
    request<FullPlatformRequestedDto>('/billing', { method: 'POST', json: body }),
}
