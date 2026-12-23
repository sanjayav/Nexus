import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown } from 'lucide-react'
import { Avatar, IconButton, Table, Td, Th, Tr } from '../../../ui'
import { collapseMotion } from '../../../ui/motion'
import { useFmt } from '../../../lib/fmt'
import type { AuditExplorerEntry } from '../api'
import { auditTarget } from '../model'

/** One page of audit events; a row expands to its full detail payload. */
export default function AuditEventsTable({
  rows,
  actionLabel,
  resourceLabel,
}: {
  rows: AuditExplorerEntry[]
  actionLabel: (action: string) => string | null
  resourceLabel: (type: string) => string
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <Table className="min-w-[960px]">
      <thead>
        <tr>
          <Th sticky className="w-[190px]">
            {t('auditLogPage.table.timestamp')}
          </Th>
          <Th sticky>{t('auditLogPage.table.actor')}</Th>
          <Th sticky>{t('auditLogPage.table.action')}</Th>
          <Th sticky>{t('auditLogPage.table.resource')}</Th>
          <Th sticky>{t('auditLogPage.table.target')}</Th>
          <Th sticky>{t('auditLogPage.table.ip')}</Th>
          <Th sticky className="w-[56px]">
            <span className="sr-only">{t('auditLogPage.table.details')}</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const open = expanded.has(r.id)
          const label = actionLabel(r.action)
          const actor = r.user_name ?? r.user_email
          const detailsId = `audit-details-${r.id}`
          const target = auditTarget(r)
          return (
            <Fragment key={r.id}>
              <Tr selected={open} interactive onClick={() => toggle(r.id)}>
                <Td className="whitespace-nowrap tabular-nums" title={r.created_at}>
                  {f.tableDateTime(r.created_at, { seconds: true })}
                </Td>
                <Td className="whitespace-nowrap">
                  {actor ? (
                    <span className="inline-flex items-center gap-2">
                      <Avatar name={actor} size="xs" />
                      <span className="font-medium text-[var(--text-primary)]">{actor}</span>
                    </span>
                  ) : (
                    <span className="text-[var(--text-tertiary)]">{t('auditLogPage.table.system')}</span>
                  )}
                </Td>
                <Td>
                  {label ? (
                    <span className="flex items-baseline gap-2 whitespace-nowrap">
                      <span className="text-[var(--text-primary)]">{label}</span>
                      <code className="hidden font-mono text-caption text-[var(--text-tertiary)] xl:inline">
                        {r.action}
                      </code>
                    </span>
                  ) : (
                    <code className="font-mono text-caption text-[var(--text-primary)]">{r.action}</code>
                  )}
                </Td>
                <Td className="whitespace-nowrap">{resourceLabel(r.resource_type)}</Td>
                <Td className="max-w-[220px] truncate" title={target}>
                  {target}
                </Td>
                <Td muted className="whitespace-nowrap font-mono text-caption">
                  {r.ip_address ?? '—'}
                </Td>
                <Td className="text-right">
                  <IconButton
                    onClick={(e) => {
                      e.stopPropagation()
                      toggle(r.id)
                    }}
                    aria-expanded={open}
                    aria-controls={detailsId}
                    label={open ? t('auditLogPage.table.hide') : t('auditLogPage.table.show')}
                    icon={
                      <ChevronDown
                        className={`transition-transform duration-fast ease-out ${open ? 'rotate-180' : ''}`}
                        aria-hidden
                      />
                    }
                  />
                </Td>
              </Tr>
              <AnimatePresence initial={false}>
                {open && (
                  <tr id={detailsId} className="hover:!bg-transparent">
                    <td colSpan={7} className="!p-0">
                      <motion.div {...collapseMotion}>
                        <pre className="whitespace-pre-wrap break-words bg-[var(--bg-subtle)] px-5 py-3 font-mono text-caption text-[var(--text-secondary)]">
                          {JSON.stringify(r.details ?? {}, null, 2)}
                        </pre>
                      </motion.div>
                    </td>
                  </tr>
                )}
              </AnimatePresence>
            </Fragment>
          )
        })}
      </tbody>
    </Table>
  )
}
