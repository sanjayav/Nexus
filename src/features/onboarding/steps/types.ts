import type { SetupChecklistState, SetupStepKey } from '../../../lib/api'

export interface StepProps {
  state: SetupChecklistState
  index: number
  total: number
  /** New server state after a save; `advance` moves to the next step. */
  onSaved: (next: SetupChecklistState, advance?: boolean) => void
  onBack?: () => void
  goTo: (key: SetupStepKey) => void
  /** Re-fetch the checklist (after a change made through another endpoint). */
  refresh: () => Promise<void>
}
