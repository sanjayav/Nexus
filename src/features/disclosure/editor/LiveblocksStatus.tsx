import { Loader2, WifiOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useIsInsideRoom, useStatus } from '../../../lib/liveblocks'
import { integrationMissing, useIntegrationStatus } from '../../../lib/integrations'
import { StatusPill, Tooltip } from '../../../ui'

/**
 * Realtime status for the disclosure editor:
 *   solo mode  — realtime is not configured on this deployment (edits are
 *                saved, they just don't stream to teammates; not an error)
 *   connecting — handshake or reconnect in flight
 *   offline    — the room dropped; edits still save and the room catches up
 *   connected  — nothing (presence avatars carry the signal)
 */
export function LiveblocksStatus() {
  const { t } = useTranslation()
  const inside = useIsInsideRoom()
  if (integrationMissing(useIntegrationStatus(), 'realtime')) {
    return (
      <Tooltip content={t('components.live.soloTitle')}>
        <span className="inline-flex">
          <StatusPill tone="neutral" size="sm" icon={<WifiOff aria-hidden />}>
            {t('components.live.solo')}
          </StatusPill>
        </span>
      </Tooltip>
    )
  }
  return inside ? <RoomStatus /> : null
}

function RoomStatus() {
  const { t } = useTranslation()
  const status = useStatus()
  if (status === 'connecting' || status === 'reconnecting' || status === 'initial') {
    const reconnecting = status === 'reconnecting'
    return (
      <Tooltip content={reconnecting ? t('components.live.reconnectingTitle') : t('components.live.connectingTitle')}>
        <span className="inline-flex">
          <StatusPill tone="warning" size="sm" icon={<Loader2 className="animate-spin" aria-hidden />}>
            {reconnecting ? t('components.live.reconnecting') : t('components.live.connecting')}
          </StatusPill>
        </span>
      </Tooltip>
    )
  }
  if (status === 'disconnected') {
    return (
      <Tooltip content={t('components.live.offlineTitle')}>
        <span className="inline-flex">
          <StatusPill tone="danger" size="sm" icon={<WifiOff aria-hidden />}>
            {t('components.live.offline')}
          </StatusPill>
        </span>
      </Tooltip>
    )
  }
  return null
}
