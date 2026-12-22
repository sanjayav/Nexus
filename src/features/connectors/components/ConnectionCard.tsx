import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import { IconTile, StatusPill } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import type { ConnectorAdapterInfo, ConnectorConnectionRow } from '../api'
import { CONNECTION_TONE, adapterName, iconForProvider } from '../model'

/** One of the organisation's connections — the whole card opens its detail page. */
export default function ConnectionCard({
  connection: c,
  adapter,
  zh,
}: {
  connection: ConnectorConnectionRow
  adapter?: ConnectorAdapterInfo
  zh: boolean
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const tone = CONNECTION_TONE[c.status]
  return (
    <Link
      to={`/data/connectors/${c.id}`}
      className="surface-paper surface-interactive group flex min-w-0 flex-col p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
    >
      <div className="flex items-start gap-3">
        <IconTile icon={iconForProvider(c.provider, adapter?.category)} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate type-h3 text-[var(--text-primary)]">{c.display_name}</h3>
          <p className="mt-0.5 truncate text-caption text-[var(--text-tertiary)]">
            {adapter ? adapterName(adapter, zh) : c.provider} · {t(`connectorDetail.authTypes.${c.auth_type}`)}
          </p>
        </div>
        <StatusPill tone={tone.tone} dot={tone.dot}>
          {t(`connectorDetail.connectionStatus.${c.status}`)}
        </StatusPill>
      </div>
      {c.status === 'error' && c.last_sync_error ? (
        <p className="mt-4 line-clamp-2 text-small text-[var(--status-danger)]">{c.last_sync_error}</p>
      ) : (
        <p className="mt-4 text-small text-[var(--text-secondary)]">
          {c.last_sync_at
            ? t('connectorsPage.connections.lastSync', { when: f.relative(c.last_sync_at) })
            : t('connectorsPage.connections.neverSynced')}
        </p>
      )}
      <span className="mt-4 inline-flex items-center gap-1 text-small font-medium text-[var(--text-primary)]">
        {t('connectorsPage.live.manage')}
        <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden />
      </span>
    </Link>
  )
}
