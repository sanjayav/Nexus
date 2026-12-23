import { Database, ListChecks, PenLine, Route, Send, Stamp, type LucideIcon } from 'lucide-react'
import type { StageKey } from './run'

/** One icon per stage of the cycle, shared by the setup, the rail and the canvas header. */
export const STAGE_ICONS: Record<StageKey, LucideIcon> = {
  plan: Route,
  collect: Database,
  review: ListChecks,
  write: PenLine,
  sign: Stamp,
  publish: Send,
}
