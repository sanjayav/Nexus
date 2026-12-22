/**
 * Data-entry endpoints. The questionnaire tree and assignment writes live in
 * the shared clients (src/lib/api/collection, src/lib/api/assignments) because
 * My Tasks and the disclosure editor use them too; this module is the one
 * door the data-entry pages go through.
 */
import { assignmentsApi, type QuestionAssignment } from '../../lib/api/assignments'
import { nexus, type NexusQuestionnaireItem } from '../../lib/api/collection'

export type { QuestionAssignment, NexusQuestionnaireItem }
export type AssignmentStatus = QuestionAssignment['status']

/** The patch the spreadsheet sends for one cell or one status move. */
export interface AssignmentPatch {
  value?: number | null
  formula?: string | null
  status?: AssignmentStatus
}

export const dataEntryApi = {
  /** Questionnaire items of one framework (deduplicated by the client). */
  tree: (frameworkId: string): Promise<NexusQuestionnaireItem[]> => nexus.tree(frameworkId),
  /**
   * Patch an assignment. Versioned: a stale tab gets 409 `edit_conflict`
   * (isEditConflict / conflictCurrent in src/lib/api/assignments).
   */
  updateAssignment: (id: string, patch: AssignmentPatch): Promise<QuestionAssignment | null> =>
    assignmentsApi.updateAssignment(id, patch),
}
