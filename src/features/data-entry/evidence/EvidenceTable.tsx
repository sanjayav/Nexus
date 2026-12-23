import { useTranslation } from 'react-i18next'
import { ArrowUpRight, Paperclip } from 'lucide-react'
import { IconButton, StatusPill, Table, Td, Th, Tr } from '../../../ui'
import { itemLabel } from '../../../lib/itemLabel'
import { useFmt } from '../../../lib/fmt'
import type { QuestionAssignment } from '../api'
import { fileCount } from './model'

interface Props {
  rows: readonly QuestionAssignment[]
  entityName: (id: string) => string
  onOpen: (a: QuestionAssignment) => void
}

/** Disclosures with their evidence: a table on wide screens, a list on phones. */
export default function EvidenceTable({ rows, entityName, onOpen }: Props) {
  const { t, i18n } = useTranslation()
  const f = useFmt()

  return (
    <>
      <Table className="hidden min-w-[820px] md:table">
        <thead>
          <tr>
            <Th sticky className="!pl-4">
              {t('evidence.columns.disclosure')}
            </Th>
            <Th sticky>{t('evidence.columns.entity')}</Th>
            <Th sticky numeric className="w-[88px]">
              {t('evidence.columns.files')}
            </Th>
            <Th sticky className="w-[132px]">
              {t('evidence.columns.status')}
            </Th>
            <Th sticky>{t('evidence.columns.assignee')}</Th>
            <Th sticky numeric className="w-[120px]">
              {t('evidence.columns.lastUpdated')}
            </Th>
            <Th sticky className="w-12 !pr-4">
              <span className="sr-only">{t('evidence.openDisclosure')}</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => {
            const n = fileCount(a)
            return (
              <Tr
                key={a.id}
                interactive
                className="group"
                onClick={() => {
                  onOpen(a)
                }}
              >
                <Td className="max-w-[460px] !pl-4">
                  <div className="flex min-w-0 items-baseline gap-3">
                    <span className="w-[52px] flex-shrink-0 font-mono text-caption text-[var(--text-tertiary)]">
                      {a.gri_code}
                    </span>
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {itemLabel(a, i18n.language)}
                    </span>
                  </div>
                </Td>
                <Td muted className="max-w-[200px] truncate">
                  {entityName(a.entityId) || '—'}
                </Td>
                <Td numeric>
                  <span
                    className={`inline-flex items-center justify-end gap-1.5 ${n === 0 ? 'text-[var(--text-tertiary)]' : ''}`}
                  >
                    <Paperclip className="h-3.5 w-3.5 text-[var(--text-tertiary)]" aria-hidden />
                    {f.number(n)}
                  </span>
                </Td>
                <Td>
                  <StatusPill status={a.status} size="sm" />
                </Td>
                <Td className="max-w-[200px] truncate">{a.assigneeName || '—'}</Td>
                <Td numeric muted className="whitespace-nowrap">
                  {a.last_updated ? f.tableDate(a.last_updated) : '—'}
                </Td>
                <Td className="!pr-4 text-right">
                  <IconButton
                    reveal="dim"
                    label={t('evidence.openNamed', { code: a.gri_code })}
                    icon={<ArrowUpRight aria-hidden />}
                    onClick={(e) => {
                      e.stopPropagation()
                      onOpen(a)
                    }}
                  />
                </Td>
              </Tr>
            )
          })}
        </tbody>
      </Table>

      <ul className="divide-y divide-[var(--border-subtle)] md:hidden">
        {rows.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              onClick={() => {
                onOpen(a)
              }}
              className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors duration-micro hover:bg-[var(--bg-hover)]"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-caption text-[var(--text-tertiary)]">{a.gri_code}</span>
                  <StatusPill status={a.status} size="sm" />
                </div>
                <div className="mt-0.5 text-small font-medium text-[var(--text-primary)]">
                  {itemLabel(a, i18n.language)}
                </div>
                <div className="mt-0.5 text-caption tabular-nums text-[var(--text-tertiary)]">
                  {[
                    t('evidence.description.fileCount', { count: fileCount(a) }),
                    entityName(a.entityId),
                    a.last_updated ? f.date(a.last_updated) : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
              <ArrowUpRight className="mt-1 h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
