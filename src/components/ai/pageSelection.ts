/**
 * What the user has open on the page (an assignment, a report section, …),
 * so the assistant can say "about this item" without the page and the
 * assistant importing each other. A page-level component declares it with
 * `useDeclareAiSelection()` while it is mounted; the assistant reads it with
 * `useAiSelection()`. In memory only.
 */
import { useEffect, useSyncExternalStore } from 'react'
import type { AiPageContext } from '../../lib/api/ai'

export type AiSelection = NonNullable<AiPageContext['selected']> & {
  /** The report the item belongs to, when it is part of one. */
  reportId?: string
}

let current: AiSelection | null = null
const listeners = new Set<() => void>()

function set(next: AiSelection | null) {
  current = next
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export function useAiSelection(): AiSelection | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  )
}

/** Declare the open item while the calling component is mounted (null declares nothing). */
export function useDeclareAiSelection(selection: AiSelection | null) {
  const kind = selection?.kind
  const id = selection?.id
  const label = selection?.label
  const reportId = selection?.reportId
  useEffect(() => {
    if (!kind || !id) return
    const mine: AiSelection = { kind, id, label: label?.slice(0, 300), reportId }
    set(mine)
    return () => {
      if (current === mine) set(null)
    }
  }, [kind, id, label, reportId])
}
