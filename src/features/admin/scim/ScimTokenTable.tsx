import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { StatusPill, Table, TableFrame, Td, Th } from '../../../ui'
import { listItemMotion } from '../../../ui/motion'
import { useFmt } from '../../../lib/fmt'
import RevokeButton from '../../../components/shared/RevokeButton'
import type { ScimToken } from '../api'

export default function ScimTokenTable({
  tokens,
  revokingId,
  roleLabel,
  onRevoke,
}: {
  tokens: ScimToken[]
  revokingId: string | null
  roleLabel: (slug: string) => string
  onRevoke: (tok: ScimToken) => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const active = tokens.filter((x) => x.isActive).length
  return (
    <TableFrame
      maxHeight="min(60vh, 560px)"
      footer={
        <span className="tabular-nums">
          {t('scim.table.count', { active: f.number(active), total: f.number(tokens.length) })}
        </span>
      }
    >
      <Table className="min-w-[680px]" aria-label={t('scim.table.heading')}>
        <thead>
          <tr>
            <Th sticky>{t('scim.table.prefix')}</Th>
            <Th sticky>{t('scim.table.defaultRole')}</Th>
            <Th sticky>{t('scim.table.status')}</Th>
            <Th sticky>{t('scim.table.lastUsed')}</Th>
            <Th sticky>{t('scim.table.created')}</Th>
            <Th sticky className="text-right">
              <span className="sr-only">{t('scim.table.actions')}</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          <AnimatePresence initial={false}>
            {tokens.map((tok) => (
              <motion.tr key={tok.id} layout {...listItemMotion} className="group">
                <Td className="whitespace-nowrap font-mono text-caption">{tok.prefix}…</Td>
                <Td className="whitespace-nowrap">{roleLabel(tok.defaultRoleSlug)}</Td>
                <Td>
                  {tok.isActive ? (
                    <StatusPill tone="success" dot>
                      {t('scim.table.active')}
                    </StatusPill>
                  ) : (
                    <StatusPill tone="neutral">{t('scim.table.revoked')}</StatusPill>
                  )}
                </Td>
                <Td className="whitespace-nowrap" muted={!tok.lastUsedAt}>
                  {tok.lastUsedAt ? (
                    <time dateTime={tok.lastUsedAt} title={f.dateTime(tok.lastUsedAt)}>
                      {f.relative(tok.lastUsedAt)}
                    </time>
                  ) : (
                    t('scim.table.never')
                  )}
                </Td>
                <Td className="whitespace-nowrap tabular-nums">{f.tableDate(tok.createdAt)}</Td>
                <Td className="text-right">
                  {tok.isActive && (
                    <RevokeButton
                      label={t('scim.table.revoke')}
                      ariaLabel={t('scim.table.revokeNamed', { prefix: tok.prefix })}
                      busy={revokingId === tok.id}
                      onClick={() => onRevoke(tok)}
                    />
                  )}
                </Td>
              </motion.tr>
            ))}
          </AnimatePresence>
        </tbody>
      </Table>
    </TableFrame>
  )
}
