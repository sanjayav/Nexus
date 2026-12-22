/** The platform console (Nexus staff): tenants, provisioning, trials and full-platform requests, operator audit, support access. */
import { request } from '../../lib/http/client'
import type {
  Invitation,
  InvitationStatus,
  SetupChecklistState,
  SetupStepKey,
  SupportGrant,
} from '../../lib/api/tenancy'
import type { PaidPlan, SubscriptionState, UpgradeStatus } from '../../../shared/subscription'

export type { PaidPlan, UpgradeStatus } from '../../../shared/subscription'

/** Free-trial facts every tenant row carries (api/platform/tenants). */
export interface TenantTrialFacts {
  signupSource: 'operator' | 'self_serve'
  trialStartedAt: string | null
  trialEndsAt: string | null
  subscriptionState: SubscriptionState
  daysLeft: number | null
  upgradeRequested: boolean
}

export interface TenantSummary {
  id: string
  name: string
  nameZh: string | null
  legalName: string | null
  legalNameZh: string | null
  slug: string
  status: 'active' | 'suspended'
  plan: 'trial' | 'standard' | 'enterprise'
  region: string
  market: 'cn' | 'global'
  residency: string | null
  seatLimit: number | null
  uscc: string | null
  licensedFrameworks: string[] | null
  createdAt: string
  provisionedAt: string | null
  suspendedAt: string | null
  suspendedReason: string | null
  members: number
  admins: number
  pendingInvites: number
  expiredInvites: number
  lastActivity: string | null
  kickoffAt: string | null
  setup?: { completed: number; total: number; kickedOff: boolean }
  health?: string[]
}
export type TenantRow = TenantSummary & TenantTrialFacts
export interface TenantDetail extends Omit<TenantSummary, 'setup'> {
  setup: {
    steps: Array<{ key: SetupStepKey; done: boolean }>
    completed: number
    total: number
    kickoffAt: string | null
  } | null
  adminInvitations: Array<{
    id: string
    email: string
    name: string | null
    status: InvitationStatus
    expires_at: string
    created_at: string
    accepted_at: string | null
    send_count: number
  }>
  supportGrants: Array<SupportGrant & { active: boolean }>
  audit: Array<{
    id: string
    operator_email: string
    action: string
    details: Record<string, unknown>
    created_at: string
  }>
}
export interface ProvisionInput {
  name: string
  nameZh?: string | null
  legalName?: string | null
  legalNameZh?: string | null
  uscc?: string | null
  market: 'cn' | 'global'
  region: string
  plan: 'trial' | 'standard' | 'enterprise'
  seatLimit?: number | null
  frameworks: string[]
  admin: { name: string; email: string; locale?: 'en' | 'zh' | null }
}
/** A request for the full platform (api/platform/upgrade-requests). */
export interface UpgradeRequestRow extends TenantTrialFacts {
  id: string
  orgId: string
  orgName: string
  orgNameZh: string | null
  orgSlug: string
  orgStatus: string
  market: 'cn' | 'global'
  plan: string
  seatLimit: number | null
  requestedBy: { id: string; name: string; email: string } | null
  seats: number | null
  message: string | null
  contactPhone: string | null
  status: UpgradeStatus
  notes: string | null
  handledBy: { id: string; email: string } | null
  handledAt: string | null
  createdAt: string
}
export interface UpgradeRequestPatch {
  id: string
  status: UpgradeStatus
  notes?: string | null
  convertTo?: PaidPlan
  seats?: number | null
}

export interface OperatorAuditRow {
  id: string
  operator_email: string
  action: string
  target_org_id: string | null
  target_name: string | null
  details: Record<string, unknown>
  created_at: string
}

export const platform = {
  meta: () =>
    request<{ regions: string[]; allRegions: string[]; frameworks: string[]; plans: string[]; inviteTtlDays: number }>(
      '/platform/tenants?view=meta',
    ),
  tenants: () => request<TenantRow[]>('/platform/tenants'),
  tenant: (id: string) => request<TenantDetail & TenantTrialFacts>(`/platform/tenants?id=${encodeURIComponent(id)}`),
  audit: () => request<OperatorAuditRow[]>('/platform/tenants?view=audit'),
  provision: (input: ProvisionInput) =>
    request<{
      tenant: TenantSummary
      invitation: { id: string; email: string; inviteUrl: string; expiresAt: string; delivered: boolean }
    }>('/platform/tenants', { method: 'POST', body: JSON.stringify(input) }),
  suspend: (id: string, reason: string) =>
    request<TenantSummary>(`/platform/tenants?id=${encodeURIComponent(id)}&action=suspend`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  reactivate: (id: string) =>
    request<TenantSummary>(`/platform/tenants?id=${encodeURIComponent(id)}&action=reactivate`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  resendAdminInvite: (id: string) =>
    request<{ email: string; inviteUrl: string; expiresAt: string; delivered: boolean }>(
      `/platform/tenants?id=${encodeURIComponent(id)}&action=resend-invite`,
      { method: 'POST', body: JSON.stringify({}) },
    ),
  requestSupport: (id: string, reason: string, minutes: number) =>
    request<{ id: string; status: string }>(`/platform/tenants?id=${encodeURIComponent(id)}&action=request-support`, {
      method: 'POST',
      body: JSON.stringify({ reason, minutes }),
    }),
  extendTrial: (id: string, days: number, reason?: string) =>
    request<TenantRow>('/platform/tenants', {
      method: 'POST',
      query: { id, action: 'extend-trial' },
      json: { days, reason: reason || undefined },
    }),
  convertToFull: (id: string, plan: PaidPlan, seats?: number | null, reason?: string) =>
    request<{ tenant: TenantRow; clientEmailed: boolean; closedRequestIds: string[] }>('/platform/tenants', {
      method: 'POST',
      query: { id, action: 'convert-to-full' },
      json: { plan, seats: seats ?? undefined, reason: reason || undefined },
    }),
  upgradeRequests: () => request<UpgradeRequestRow[]>('/platform/upgrade-requests'),
  updateUpgradeRequest: (patch: UpgradeRequestPatch) =>
    request<UpgradeRequestRow & { clientEmailed?: boolean }>('/platform/upgrade-requests', {
      method: 'PATCH',
      json: patch,
    }),
  supportSnapshot: (id: string) =>
    request<{
      grant: { id: string; expires_at: string }
      setup: SetupChecklistState
      entities: Array<{ id: string; parent_id: string | null; type: string; name: string }>
      members: Array<{ name: string; email: string; is_active: boolean; roles: string[] }>
      invitations: Invitation[]
    }>(`/platform/tenants?id=${encodeURIComponent(id)}&view=support`),
}
