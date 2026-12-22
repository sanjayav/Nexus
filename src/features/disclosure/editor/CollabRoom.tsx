import { Component, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { RoomProvider, roomIdFor } from '../../../lib/liveblocks'
import { useAuth } from '../../../lib/session'
import { integrationState, useIntegrationStatus } from '../../../lib/integrations'

/**
 * The editor's Liveblocks room (org-scoped id) with presence for the
 * selected cell. No room is opened until the health probe answers, and none
 * on a deployment without realtime (solo mode); if the realtime layer
 * throws, the editor keeps working without collaboration.
 */
export default function CollabRoom({
  frameworkId,
  activeCellId,
  children,
}: {
  frameworkId: string
  activeCellId: string | null
  children: ReactNode
}) {
  const { user } = useAuth()
  const { t } = useTranslation()
  const realtime = integrationState(useIntegrationStatus(), 'realtime')
  if (realtime === 'loading' || realtime === 'missing') return <>{children}</>
  return (
    <CollabBoundary fallback={children}>
      <RoomProvider
        id={roomIdFor(frameworkId, user?.tenantId ?? 'anon')}
        initialPresence={{
          userId: user?.id ?? null,
          name: user?.name ?? user?.email ?? t('disclosureEditor.page.unknownUser'),
          email: user?.email ?? '',
          color: '',
          activeCellId,
          selectionAt: Date.now(),
        }}
      >
        {children}
      </RoomProvider>
    </CollabBoundary>
  )
}

class CollabBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch(err: Error) {
    if (import.meta.env.DEV) console.warn('[disclosure-editor] realtime collaboration disabled:', err.message)
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
