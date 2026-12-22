import { useTranslation } from 'react-i18next'
import { useEffect } from 'react'
import { useIsInsideRoom, useOthers, useUpdateMyPresence } from '../../../lib/liveblocks'
import { AvatarStack } from '../../../ui'

/**
 * Realtime presence for the disclosure editor (Liveblocks). Every export is
 * a no-op outside a <RoomProvider>, so the editor works without the realtime
 * layer. Colours come from the room (one per collaborator) so the avatar and
 * the ring on the cell they are editing match.
 */

interface Person {
  connectionId: number
  name: string
  email: string
  color: string
}

function usePeople(cellId?: string): Person[] {
  const others = useOthers()
  const { t } = useTranslation()
  return others
    .filter((o) => cellId === undefined || o.presence.activeCellId === cellId)
    .map((o) => ({
      connectionId: o.connectionId,
      name: o.info.name || t('disclosureEditor.progress.user'),
      email: o.info.email,
      color: o.presence.color || o.info.color || 'var(--color-brand)',
    }))
}

function Stack({
  people,
  max,
  size,
  label,
  more,
}: {
  people: Person[]
  max: number
  size: 'sm' | 'md'
  label: (p: Person) => string
  more: (n: number) => string
}) {
  return (
    <AvatarStack
      people={people.map((p) => ({ id: p.connectionId, name: p.name, label: label(p), color: p.color }))}
      max={max}
      size={size}
      moreLabel={more}
    />
  )
}

/** Everyone else in the room (top bar). */
export function PresenceAvatars() {
  return useIsInsideRoom() ? <RoomAvatars /> : null
}

function RoomAvatars() {
  const { t } = useTranslation()
  const people = usePeople()
  if (people.length === 0) return null
  return (
    <div aria-label={t('disclosureEditor.progress.othersAria', { count: people.length })} role="group">
      <Stack
        people={people}
        max={5}
        size="md"
        label={(p) => (p.email ? `${p.name} (${p.email})` : p.name)}
        more={(n) => t('disclosureEditor.progress.moreInRoom', { count: n })}
      />
    </div>
  )
}

/** Collaborators focused on one cell. */
export function CellRemoteEditors({ cellId }: { cellId: string }) {
  return useIsInsideRoom() ? <CellAvatars cellId={cellId} /> : null
}

function CellAvatars({ cellId }: { cellId: string }) {
  const { t } = useTranslation()
  const people = usePeople(cellId)
  return (
    <Stack
      people={people}
      max={3}
      size="sm"
      label={(p) => t('disclosureEditor.document.isHere', { name: p.name })}
      more={(n) => t('disclosureEditor.document.moreHere', { count: n })}
    />
  )
}

/** A ring in the colour of the first collaborator focused on `cellId` (drawn over the cell row). */
export function CellRemoteRing({ cellId }: { cellId: string }) {
  return useIsInsideRoom() ? <RemoteRing cellId={cellId} /> : null
}

function RemoteRing({ cellId }: { cellId: string }) {
  const others = useOthers()
  const owner = others.find((o) => o.presence.activeCellId === cellId)
  const color = owner ? owner.presence.color || owner.info.color : null
  if (!color) return null
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-0 rounded-[var(--radius-lg)]"
      style={{ boxShadow: `inset 0 0 0 1.5px ${color}` }}
    />
  )
}

/** Publishes the local user's focused cell to room presence (renders nothing). */
export function PublishActiveCell({ activeCellId }: { activeCellId: string | null }) {
  return useIsInsideRoom() ? <Publisher activeCellId={activeCellId} /> : null
}

function Publisher({ activeCellId }: { activeCellId: string | null }) {
  const update = useUpdateMyPresence()
  useEffect(() => {
    update({ activeCellId, selectionAt: Date.now() })
  }, [activeCellId, update])
  return null
}
