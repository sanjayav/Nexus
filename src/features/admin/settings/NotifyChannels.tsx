import { useTranslation } from 'react-i18next'
import { ServerCog } from 'lucide-react'
import { Banner, SkeletonCard, StateBoundary } from '../../../ui'
import { ReadOnlyNote } from '../../../components/settings/primitives'
import { useOrgWebhooks } from '../queries'
import { ChannelCard } from './channels/ChannelCard'
import { CHANNELS } from './channels/model'

/**
 * Team-chat channels: DingTalk, Feishu and WeCom group robots that receive
 * workflow notifications. Admin-only; everyone else sees a note.
 */
export default function NotifyChannels({ canEdit }: { canEdit: boolean }) {
  const { t } = useTranslation()
  const query = useOrgWebhooks(canEdit)

  if (!canEdit) return <ReadOnlyNote>{t('notifyChannels.readOnly')}</ReadOnlyNote>

  return (
    <StateBoundary
      loading={query.isPending}
      error={query.error}
      hasData={!!query.data}
      onRetry={() => void query.refetch()}
      errorState={{ title: t('notifyChannels.loadError') }}
      skeleton={
        <div className="grid gap-3">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      }
    >
      {() =>
        query.data && (
          <div className="space-y-3">
            {query.data.env_fallback_active && (
              <Banner tone="info" icon={<ServerCog />} title={t('notifyChannels.envFallback.title')}>
                {t('notifyChannels.envFallback.body')}
              </Banner>
            )}
            <ul className="grid gap-3">
              {CHANNELS.map((ch) => (
                <ChannelCard key={ch} channel={ch} row={query.data.channels.find((c) => c.channel === ch) ?? null} />
              ))}
            </ul>
          </div>
        )
      }
    </StateBoundary>
  )
}
