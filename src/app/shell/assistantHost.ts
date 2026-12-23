import { lazy, type LazyExoticComponent } from 'react'
import type { AssistantPanelComponent } from '../../lib/assistantSlot'

/**
 * Finds the assistant feature's panel at build time (contract:
 * src/lib/assistantSlot.ts). The glob is empty until the feature ships
 * `features/assistant/AssistantPanel.tsx`, so the shell builds with or
 * without it and the panel's code stays out of the first load.
 */
const modules = import.meta.glob<{ default: AssistantPanelComponent }>('../../features/assistant/AssistantPanel.tsx')
const load = Object.values(modules).at(0)

/** The feature's panel, lazily loaded; null while the feature is not in the build. */
export const FeatureAssistantPanel: LazyExoticComponent<AssistantPanelComponent> | null = load ? lazy(load) : null
