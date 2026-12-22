import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import { Button, IconTile, StatusPill } from '../../../ui'
import type { ConnectorAdapterInfo, ConnectorConnectionRow } from '../api'
import { adapterDescription, adapterName, adapterState, iconForProvider } from '../model'

interface Props {
  adapter: ConnectorAdapterInfo
  connection?: ConnectorConnectionRow
  zh: boolean
  connecting: boolean
  onConnect: (a: ConnectorAdapterInfo) => void
}

/** A connectable integration: what the system is, and connect or manage it. */
export default function AdapterCard({ adapter: a, connection, zh, connecting, onConnect }: Props) {
  const { t } = useTranslation()
  const state = adapterState(connection)
  const name = adapterName(a, zh)

  return (
    <article className="surface-paper flex min-w-0 flex-col p-5" aria-label={name}>
      <div className="flex items-start gap-3">
        <IconTile icon={iconForProvider(a.id, a.category)} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate type-h3 text-[var(--text-primary)]">{name}</h3>
          <p className="mt-0.5 text-caption text-[var(--text-tertiary)]">
            {t(`connectorsPage.categories.${a.category}`, { defaultValue: a.category })}
          </p>
        </div>
        {state === 'connected' && (
          <StatusPill tone="success" dot>
            {t('connectorsPage.live.connected')}
          </StatusPill>
        )}
        {state === 'error' && <StatusPill tone="danger">{t('connectorsPage.live.error')}</StatusPill>}
        {state === 'disconnected' && <StatusPill tone="neutral">{t('connectorsPage.live.disconnected')}</StatusPill>}
        {state === 'pending' && (
          <StatusPill tone="info" dot>
            {t('connectorDetail.connectionStatus.pending')}
          </StatusPill>
        )}
      </div>
      <p className="mt-3 line-clamp-2 text-small text-[var(--text-secondary)]">{adapterDescription(a, zh)}</p>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        {connection ? (
          <Link
            to={`/data/connectors/${connection.id}`}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-md)] border border-[var(--border-default)] px-3 text-small font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-hover)]"
          >
            {t('connectorsPage.live.manage')} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        ) : (
          <Button size="sm" loading={connecting} onClick={() => onConnect(a)}>
            {t('connectorsPage.live.connect')}
          </Button>
        )}
      </div>
    </article>
  )
}
