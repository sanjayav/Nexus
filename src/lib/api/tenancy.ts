/**
 * Tenancy and onboarding: invitations, the setup checklist and the support
 * access grants a tenant admin approves for Nexus staff.
 */
import { request } from '../http/client'

export type InvitationStatus = 'pending' | 'expired' | 'accepted' | 'revoked'

export interface InvitationLookup {
  status: InvitationStatus | 'suspended'
  email: string
  name: string | null
  orgName: string
  orgNameZh: string | null
  market: 'cn' | 'global'
  roleSlug: string | null
  roleName: string | null
  roleNameZh: string | null
  entityName: string | null
  expiresAt: string
  locale: string | null
}

export interface Invitation {
  id: string
  email: string
  name: string | null
  kind: 'member' | 'first_admin'
  status: InvitationStatus
  roleId: string | null
  roleSlug: string | null
  roleName: string | null
  entityId: string | null
  entityName: string | null
  locale: string | null
  invitedByName: string | null
  createdAt: string
  expiresAt: string
  lastSentAt: string | null
  sendCount: number
  acceptedAt: string | null
}

export interface NewInvitation {
  email: string
  name: string
  roleId: string
  entityId?: string | null
  locale?: 'en' | 'zh' | null
}
export interface InvitationLink {
  id: string
  email: string
  inviteUrl: string
  delivered: boolean
}

export const invitations = {
  list: () => request<Invitation[]>('/invitations'),
  create: (rows: NewInvitation[]) =>
    request<{ invitations: InvitationLink[]; emailConfigured: boolean }>('/invitations', {
      method: 'POST',
      json: { invitations: rows },
    }),
  resend: (id: string) =>
    request<{ invitation: Invitation; inviteUrl: string; delivered: boolean }>(
      `/invitations?action=resend&id=${encodeURIComponent(id)}`,
      { method: 'POST' },
    ),
  revoke: (id: string) =>
    request<{ invitation: Invitation }>(`/invitations?action=revoke&id=${encodeURIComponent(id)}`, { method: 'POST' }),
}

export type SetupStepKey = 'profile' | 'entities' | 'period' | 'roles' | 'invite' | 'assign' | 'kickoff'
export interface SetupStepState {
  key: SetupStepKey
  done: boolean
  missing: string[]
  counts?: Record<string, number>
}
export interface OrgProfile {
  name: string
  nameZh: string | null
  legalName: string | null
  legalNameZh: string | null
  uscc: string | null
  stockCodeA: string | null
  stockCodeH: string | null
  listingVenue: string | null
  industry: string | null
  consolidationMethod: string | null
  country: string | null
}
export interface SetupPeriod {
  id: string
  frameworkId: string
  year: number
  label: string
  status: string
  startDate: string | null
  endDate: string | null
  submissionDeadline: string | null
}
export interface SetupChecklistState {
  orgId: string
  market: 'cn' | 'global'
  steps: SetupStepState[]
  completed: number
  total: number
  readyForKickoff: boolean
  kickoffAt: string | null
  kickoffYear: number | null
  year: number | null
  profile: OrgProfile
  licensedFrameworks: string[] | null
  enabledFrameworks: string[]
  availableFrameworks: string[]
  periods: SetupPeriod[]
  notified?: number
}

export interface SetupQuestion {
  id: string
  section: string
  subsection: string
  subsection_zh?: string | null
  gri_code: string
  line_item: string
  line_item_zh?: string | null
  unit: string | null
}

export const setupChecklist = {
  get: () => request<SetupChecklistState>('/setup-checklist'),
  /** One row per (code, line item) of a framework's questionnaire — for the assign step. */
  questions: (frameworkId: string) =>
    request<SetupQuestion[]>(`/org?view=questions&framework_id=${encodeURIComponent(frameworkId)}`),
  saveProfile: (p: Omit<OrgProfile, 'country'> & { country?: string | null }) =>
    request<SetupChecklistState>('/setup-checklist', { method: 'POST', json: { action: 'profile', ...p } }),
  savePeriod: (p: {
    year: number
    startDate: string
    endDate: string
    submissionDeadline: string
    frameworks: string[]
  }) => request<SetupChecklistState>('/setup-checklist', { method: 'POST', json: { action: 'period', ...p } }),
  confirmRoles: () =>
    request<SetupChecklistState>('/setup-checklist', { method: 'POST', json: { action: 'confirm-roles' } }),
  kickoff: () => request<SetupChecklistState>('/setup-checklist', { method: 'POST', json: { action: 'kickoff' } }),
}

export interface SupportGrant {
  id: string
  operator_email: string
  reason: string
  duration_minutes: number
  status: 'pending' | 'approved' | 'denied' | 'revoked'
  requested_at: string
  decided_at: string | null
  expires_at: string | null
  active?: boolean
  decided_by_name?: string | null
}

export const supportAccess = {
  list: () => request<SupportGrant[]>('/support-access'),
  decide: (id: string, action: 'approve' | 'deny' | 'revoke') =>
    request<SupportGrant>(`/support-access?action=${action}&id=${encodeURIComponent(id)}`, { method: 'POST' }),
}
