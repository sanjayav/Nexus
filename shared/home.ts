/**
 * Persona homes — the contract between GET /api/dashboard/home and the SPA's
 * `/` (src/features/home).
 *
 * The server decides WHICH blocks a user gets, strictly from the session's
 * permissions (shared/access), and fills them with data scoped to that user:
 * "mine" means assigned to me, queues exclude what I prepared (four-eyes) and
 * stay inside my entity subtree. The persona only chooses the layout and the
 * order of blocks; it never grants anything.
 */
import { canonicalRoleSlug, hasPermission, type SystemRoleSlug } from './access/index.js'

export type HomePersona =
  | 'operator'
  | 'admin'
  | 'report_owner'
  | 'approver'
  | 'reviewer'
  | 'contributor'
  | 'author'
  | 'board'
  | 'auditor'
  | 'viewer'

const BY_ROLE: Record<SystemRoleSlug, HomePersona> = {
  platform_operator: 'operator',
  platform_admin: 'admin',
  group_sustainability_officer: 'approver',
  report_owner: 'report_owner',
  board_signatory: 'board',
  subsidiary_lead: 'reviewer',
  plant_manager: 'contributor',
  section_author: 'author',
  narrative_owner: 'author',
  data_contributor: 'contributor',
  auditor: 'auditor',
  viewer: 'viewer',
}

/**
 * Persona from the session: the server's primaryRole for system roles; for
 * custom roles, the strongest capability the permission list grants.
 */
export function homePersona(input: {
  primaryRole?: string | null
  permissions?: readonly string[] | null
  isPlatformOperator?: boolean
}): HomePersona {
  const perms = input.permissions ?? []
  const role = canonicalRoleSlug(input.primaryRole ?? null)
  if (role) return BY_ROLE[role]
  if (input.isPlatformOperator) return 'operator'
  const has = (p: string) => hasPermission(perms, p)
  if (has('admin.users')) return 'admin'
  if (has('reports.signoff')) return 'board'
  if (has('workflow.approve')) return 'approver'
  if (has('reports.publish')) return 'report_owner'
  if (has('workflow.review')) return 'reviewer'
  if (has('reports.author')) return 'author'
  if (has('data.enter')) return 'contributor'
  if (has('audit.view')) return 'auditor'
  return 'viewer'
}

export type AssignmentStatus = 'not_started' | 'in_progress' | 'submitted' | 'reviewed' | 'approved' | 'rejected'
export const ASSIGNMENT_STATUSES: readonly AssignmentStatus[] = [
  'not_started',
  'in_progress',
  'rejected',
  'submitted',
  'reviewed',
  'approved',
]

export interface HomePeriod {
  id: string
  label: string
  year: number
  frameworkId: string
  status: string
  submissionDeadline: string | null
  /** Whole days until the internal submission deadline (negative = past). */
  daysLeft: number | null
}

export interface HomeDeadline {
  kind: 'internal' | 'exchange'
  /** Localised title (exchange rule from the regulatory calendar), or null for the internal deadline. */
  title: string | null
  date: string
  daysLeft: number
}

export interface HomeItem {
  id: string
  frameworkId: string
  code: string
  label: string
  entityName: string | null
  status: AssignmentStatus
  dueDate: string | null
  overdue: boolean
  /** Reviewer's note when the item was sent back. */
  returnNote: string | null
  returnedBy: string | null
  assigneeName: string | null
  /** Hours since it entered the current queue stage (queues only). */
  ageHours: number | null
  evidenceCount: number
}

export interface HomeMine {
  counts: {
    open: number
    returned: number
    overdue: number
    dueThisWeek: number
    awaitingReview: number
    approved: number
    total: number
  }
  /** Returned first, then overdue, then by due date. */
  items: HomeItem[]
}

export interface HomeQueue {
  stage: 'review' | 'approval'
  count: number
  /** Items excluded because the viewer prepared or submitted them (four-eyes). */
  excludedOwn: number
  ageBuckets: { under2d: number; d2to7: number; over7d: number }
  /** Oldest first. */
  items: HomeItem[]
}

export interface HeatRow {
  key: string
  label: string
  counts: Record<AssignmentStatus, number>
  overdue: number
  total: number
}

export interface OwnerOverdue {
  userId: string | null
  email: string
  name: string
  count: number
  oldestDue: string
  assignmentIds: string[]
  /** Last 催办 for any of these items (ISO), from assignment_reminders. */
  lastChasedAt: string | null
}

export interface HomeProgress {
  orgWide: boolean
  byFramework: HeatRow[]
  byEntity: HeatRow[]
  overdueByOwner: OwnerOverdue[]
}

export interface HomeAccess {
  users: { total: number; active: number; inactive: number; withoutRole: number }
  admins: number
  invites: { pending: number; expired: number }
  unassignedItems: number | null
  entities: number
  enabledFrameworks: number
}

/** Tenant setup checklist (E1's server/setup/state.ts), condensed for the admin home. */
export interface HomeSetup {
  completed: number
  total: number
  readyForKickoff: boolean
  kickoffAt: string | null
  steps: Array<{ key: string; done: boolean }>
}

export interface HomeChapter {
  id: string
  reportId: string
  reportTitle: string
  number: string
  title: string
  status: 'not_started' | 'drafting' | 'in_review' | 'returned' | 'final'
  dueDate: string | null
  overdue: boolean
  stale: boolean
  returnNote: string | null
  role: 'owner' | 'reviewer'
}

export interface HomeSignature {
  reportId: string
  reportTitle: string
  versionId: string
  versionLabel: string
  contentHash: string
  frozenAt: string
  signed: number
  required: number
  signedByMe: boolean
}

export interface HomeReportStatus {
  reportId: string
  title: string
  state: string
  sections: { total: number; final: number; inReview: number; returned: number; stale: number }
  signatures: { required: number; signed: number } | null
}

export interface HomeSummary {
  year: number | null
  assignments: { total: number; approved: number; inReview: number; open: number; overdue: number }
  report: HomeReportStatus | null
  lastPublished: { version: number; publishedAt: string; verificationToken: string | null } | null
}

export interface HomeAuditor {
  approved: number
  approvedWithEvidence: number
  published: Array<{
    id: string
    version: number
    frameworkId: string
    publishedAt: string
    verificationToken: string | null
    assuranceStatus: string | null
  }>
  assuranceOpen: number
}

export interface HomeOperator {
  tenants: { total: number; active: number; suspended: number; byRegion: Record<string, number> }
}

export interface HomeResponse {
  persona: HomePersona
  generatedAt: string
  locale: 'en' | 'zh'
  period: HomePeriod | null
  deadlines: HomeDeadline[]
  unreadNotifications: number | null
  mine?: HomeMine
  review?: HomeQueue
  approval?: HomeQueue
  progress?: HomeProgress
  access?: HomeAccess
  setup?: HomeSetup
  chapters?: HomeChapter[]
  signatures?: HomeSignature[]
  summary?: HomeSummary
  auditor?: HomeAuditor
  operator?: HomeOperator
}
