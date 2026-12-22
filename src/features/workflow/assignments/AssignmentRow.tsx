import { memo } from 'react'
import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { BellRing, Calculator, MessageSquare, PencilLine, SlidersHorizontal, Trash2 } from 'lucide-react'
import type { EntryMode, QuestionAssignment } from '../../../lib/api/assignments'
import { itemLabel } from '../../../lib/itemLabel'
import { useFmt } from '../../../lib/fmt'
import { Avatar, Check, IconButton, RowActions, StatusPill, Tooltip } from '../../../ui'
import { rowMotion } from '../../../ui/tableMotion'
import { daysLate, isOverdue } from './model'

const MODE_ICON: Record<EntryMode, typeof PencilLine> = { Manual: PencilLine, Calculator }

export interface RowHandlers {
  onToggle: (ids: string[], on: boolean) => void
  onOpen: (a: QuestionAssignment) => void
  onChase: (a: QuestionAssignment) => void
  onChaseWithNote: (a: QuestionAssignment) => void
  onRemove: (a: QuestionAssignment) => void
}

const stop = (e: React.SyntheticEvent) => e.stopPropagation()

/** One assignment: select, open the editor on click, chase or remove on hover. */
function AssignmentRow({
  a,
  entityName,
  selected,
  handlers,
}: {
  a: QuestionAssignment
  /** Shown when the table is not grouped by entity. */
  entityName?: string
  selected: boolean
  handlers: RowHandlers
}) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const overdue = isOverdue(a)
  const label = itemLabel(a, i18n.language)
  const modes = a.entry_modes.length ? a.entry_modes : (['Manual'] as EntryMode[])
  const canChase = a.status !== 'approved'

  return (
    <motion.tr
      {...rowMotion}
      data-selected={selected || undefined}
      aria-selected={selected}
      onClick={() => handlers.onOpen(a)}
      className="group cursor-pointer"
    >
      <td className="w-10 !pr-0" onClick={stop}>
        <Check
          checked={selected}
          onChange={(on) => handlers.onToggle([a.id], on)}
          label={t('assignments.table.select', { code: a.gri_code })}
        />
      </td>
      <td>
        <div className="flex min-w-0 items-baseline gap-2.5">
          <span className="font-mono text-caption font-medium text-[var(--text-tertiary)] whitespace-nowrap">
            {a.gri_code}
          </span>
          <span className="max-w-[420px] truncate font-medium text-[var(--text-primary)]" title={label}>
            {label}
          </span>
        </div>
      </td>
      {entityName !== undefined && <td className="whitespace-nowrap">{entityName}</td>}
      <td>
        <div className="flex min-w-0 items-center gap-2" title={a.assigneeEmail}>
          <Avatar name={a.assigneeName} size="xs" />
          <div className="min-w-0">
            <div className="max-w-[180px] truncate text-[var(--text-primary)]">{a.assigneeName}</div>
            {a.owningDepartment && (
              <div className="max-w-[180px] truncate text-caption text-[var(--text-tertiary)]">
                {a.owningDepartment}
              </div>
            )}
          </div>
        </div>
      </td>
      <td>
        <div className="flex items-center gap-1">
          {modes.map((m) => {
            const Icon = MODE_ICON[m]
            const used = a.used_mode === m
            const name = t(`assignments.mode.${m}`, { defaultValue: m })
            return (
              <span
                key={m}
                title={`${name} · ${used ? t('assignments.mode.usedTitle') : t('assignments.mode.allowedTitle')}`}
                className={`inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] ${used ? 'bg-[var(--bg-active)] text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'}`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden />
                <span className="sr-only">{name}</span>
              </span>
            )
          })}
        </div>
      </td>
      <td className="whitespace-nowrap tabular-nums">
        {a.due_date ? (
          <div className={overdue ? 'text-[var(--status-danger)]' : ''}>
            <div className={overdue ? 'font-medium' : ''}>{f.date(a.due_date, { style: 'short' })}</div>
            {overdue && <div className="text-caption">{t('assignments.table.daysLate', { count: daysLate(a) })}</div>}
          </div>
        ) : (
          <span className="text-[var(--text-quaternary)]">{t('assignments.table.noDue')}</span>
        )}
      </td>
      <td>
        <StatusPill status={a.status} />
      </td>
      <td className="w-[88px] whitespace-nowrap text-right" onClick={stop}>
        <RowActions
          menuLabel={t('assignments.table.actions', { code: a.gri_code })}
          revealMenu
          items={[
            {
              id: 'edit',
              label: t('assignments.table.editRouting'),
              icon: <SlidersHorizontal />,
              onSelect: () => handlers.onOpen(a),
            },
            ...(canChase
              ? [
                  {
                    id: 'note',
                    label: t('assignments.chase.withNote'),
                    icon: <MessageSquare />,
                    onSelect: () => handlers.onChaseWithNote(a),
                  },
                ]
              : []),
            { id: 'sep', separator: true as const },
            {
              id: 'remove',
              label: t('assignments.removeLabel'),
              icon: <Trash2 />,
              danger: true,
              onSelect: () => handlers.onRemove(a),
            },
          ]}
        >
          {canChase && (
            <Tooltip content={t('assignments.chase.label')}>
              <IconButton
                label={t('assignments.chase.aria', { code: a.gri_code, name: a.assigneeName })}
                icon={<BellRing aria-hidden />}
                reveal={!overdue}
                onClick={() => handlers.onChase(a)}
                className={overdue ? '!text-[var(--status-danger)]' : ''}
              />
            </Tooltip>
          )}
        </RowActions>
      </td>
    </motion.tr>
  )
}

export default memo(AssignmentRow)
