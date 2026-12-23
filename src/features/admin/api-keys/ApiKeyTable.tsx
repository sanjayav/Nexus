import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { StatusPill, Table, TableFrame, Td, Th, Tooltip } from '../../../ui'
import { listItemMotion } from '../../../ui/motion'
import { useFmt } from '../../../lib/fmt'
import ScopeTag from '../../../components/shared/ScopeTag'
import RevokeButton from '../../../components/shared/RevokeButton'
import type { ApiKey } from '../api'

const isExpired = (k: ApiKey, now = Date.now()) => !!k.expiresAt && new Date(k.expiresAt).getTime() < now

/** Every key the organisation has issued: newest state first, revoke on row hover. */
export default function ApiKeyTable({
  keys,
  revokingId,
  onRevoke,
}: {
  keys: ApiKey[]
  revokingId: string | null
  onRevoke: (k: ApiKey) => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const active = keys.filter((k) => k.isActive && !isExpired(k)).length

  return (
    <TableFrame
      maxHeight="min(70vh, 640px)"
      footer={
        <span className="tabular-nums">
          {t('apiKeys.table.count', { active: f.number(active), total: f.number(keys.length) })}
        </span>
      }
    >
      <Table className="min-w-[820px]" aria-label={t('apiKeys.table.heading')}>
        <thead>
          <tr>
            <Th sticky>{t('apiKeys.table.name')}</Th>
            <Th sticky>{t('apiKeys.table.prefix')}</Th>
            <Th sticky>{t('apiKeys.table.scopes')}</Th>
            <Th sticky>{t('apiKeys.table.expires')}</Th>
            <Th sticky>{t('apiKeys.table.lastUsed')}</Th>
            <Th sticky>{t('apiKeys.table.status')}</Th>
            <Th sticky className="text-right">
              <span className="sr-only">{t('apiKeys.table.actions')}</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          <AnimatePresence initial={false}>
            {keys.map((k) => {
              const expired = isExpired(k)
              return (
                <motion.tr key={k.id} layout {...listItemMotion} className="group" data-key={k.name}>
                  <Td className="whitespace-nowrap">{k.name}</Td>
                  <Td className="whitespace-nowrap font-mono text-caption">{k.prefix}…</Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      {k.scopes.slice(0, 3).map((s) => (
                        <ScopeTag key={s}>{s}</ScopeTag>
                      ))}
                      {k.scopes.length > 3 && (
                        <Tooltip content={k.scopes.slice(3).join(', ')}>
                          <span tabIndex={0} className="self-center text-caption text-[var(--text-tertiary)]">
                            +{k.scopes.length - 3}
                          </span>
                        </Tooltip>
                      )}
                    </div>
                  </Td>
                  <Td className="whitespace-nowrap tabular-nums" muted={!k.expiresAt}>
                    {k.expiresAt ? f.tableDate(k.expiresAt) : t('apiKeys.table.noExpiry')}
                  </Td>
                  <Td className="whitespace-nowrap" muted={!k.lastUsedAt}>
                    {k.lastUsedAt ? (
                      <time dateTime={k.lastUsedAt} title={f.dateTime(k.lastUsedAt)}>
                        {f.relative(k.lastUsedAt)}
                      </time>
                    ) : (
                      t('apiKeys.table.never')
                    )}
                  </Td>
                  <Td>
                    {!k.isActive ? (
                      <StatusPill tone="neutral">{t('apiKeys.table.revoked')}</StatusPill>
                    ) : expired ? (
                      <StatusPill tone="warning" dot>
                        {t('apiKeys.table.expired')}
                      </StatusPill>
                    ) : (
                      <StatusPill tone="success" dot>
                        {t('apiKeys.table.active')}
                      </StatusPill>
                    )}
                  </Td>
                  <Td className="text-right">
                    {k.isActive && (
                      <RevokeButton
                        label={t('apiKeys.table.revoke')}
                        ariaLabel={t('apiKeys.table.revokeNamed', { name: k.name })}
                        busy={revokingId === k.id}
                        onClick={() => onRevoke(k)}
                      />
                    )}
                  </Td>
                </motion.tr>
              )
            })}
          </AnimatePresence>
        </tbody>
      </Table>
    </TableFrame>
  )
}
