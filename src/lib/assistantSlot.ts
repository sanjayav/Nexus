import { createContext, useContext, type ComponentType } from 'react'

/**
 * The shell's assistant slot — the whole contract between the app shell and
 * the AI assistant feature (src/features/assistant).
 *
 * The shell owns the chrome: a toggle in the top bar, a 380 px right-hand
 * column that pushes the page (a full-height sheet below lg), the palette's
 * "Ask" row and scope chips. The feature owns what is inside the column.
 *
 * To mount: default-export a component taking `AssistantPanelProps` from
 *
 *   src/features/assistant/AssistantPanel.tsx
 *
 * The shell (app/shell/assistantHost.ts) picks that file up at build time and
 * loads it lazily the first time the panel opens; while the file does not
 * exist the toggle and the Ask row are simply absent. Tests (or another host)
 * can pass a component through `<AppShell assistantPanel={…}>` instead.
 *
 * Any page inside the shell can drive the panel with `useAssistant()`. This
 * module lives in lib/ so features may import it (features never import app/).
 */

/** What the question is about: the page on screen, the open report, or everything the user may read. */
export type AssistantScope = 'page' | 'report' | 'all'

export const ASSISTANT_SCOPES: readonly AssistantScope[] = ['page', 'report', 'all']

/** A question handed to the panel from outside it (palette "Ask" row, home composer). */
export interface AssistantPrompt {
  text: string
  scope: AssistantScope
  /** Increases with every hand-off, so the same text asked twice is still a new question. */
  nonce: number
}

export interface AssistantPanelProps {
  /** The latest question handed over, or null when the user only opened the panel. */
  prompt: AssistantPrompt | null
  /** Close the column (the panel's own close button, Esc). */
  onClose: () => void
}

export type AssistantPanelComponent = ComponentType<AssistantPanelProps>

export interface AssistantControls {
  /** False when no assistant panel is mounted: hide every entry point. */
  available: boolean
  open: boolean
  toggle: () => void
  close: () => void
  /** Open the panel and hand it a question. */
  ask: (text: string, scope?: AssistantScope) => void
}

const NOOP: AssistantControls = { available: false, open: false, toggle: () => {}, close: () => {}, ask: () => {} }

export const AssistantContext = createContext<AssistantControls>(NOOP)

/** Open, close or ask the assistant from any descendant of AppShell. */
export const useAssistant = () => useContext(AssistantContext)

/** Width of the assistant column on lg and wider. */
export const ASSISTANT_WIDTH = 380
