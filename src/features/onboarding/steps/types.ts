import type { SetupChecklistState, SetupStepKey } from '../../../lib/api/tenancy'

export interface StepProps {
  state: SetupChecklistState
  index: number
  total: number
  /** Called after a save (the fresh checklist is already in the cache); `advance` moves to the next step. */
  onSaved: (advance?: boolean) => void
  onBack?: () => void
  goTo: (key: SetupStepKey) => void
}
