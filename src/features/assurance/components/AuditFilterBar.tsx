import { useTranslation } from 'react-i18next'
import { FilterX } from 'lucide-react'
import { Button, Input, MultiSelectFilter, Select, TableToolbar } from '../../../ui'
import type { ApiUser } from '../../../lib/api/users'
import { KNOWN_ACTIONS, KNOWN_RESOURCE_TYPES, auditFiltersActive, type AuditFilterState } from '../model'

/** Date range, actor, action and resource filters for the audit log, in one toolbar row. */
export default function AuditFilterBar({
  value,
  onChange,
  onClear,
  actors,
  actionLabel,
  resourceLabel,
  summary,
}: {
  value: AuditFilterState
  onChange: (patch: Partial<AuditFilterState>) => void
  onClear: () => void
  actors: ApiUser[]
  actionLabel: (action: string) => string
  resourceLabel: (type: string) => string
  summary: React.ReactNode
}) {
  const { t } = useTranslation()
  return (
    <TableToolbar
      filters={
        <>
          <div className="flex items-center gap-1.5">
            <Input
              size="sm"
              type="datetime-local"
              value={value.from}
              max={value.to || undefined}
              onChange={(e) => onChange({ from: e.target.value })}
              aria-label={t('auditLogPage.filters.from')}
              className="w-[196px]"
            />
            <span className="text-caption text-[var(--text-tertiary)]" aria-hidden>
              –
            </span>
            <Input
              size="sm"
              type="datetime-local"
              value={value.to}
              min={value.from || undefined}
              onChange={(e) => onChange({ to: e.target.value })}
              aria-label={t('auditLogPage.filters.to')}
              className="w-[196px]"
            />
          </div>
          {actors.length > 0 && (
            <Select
              size="sm"
              aria-label={t('auditLogPage.filters.actor')}
              value={value.actorId}
              onChange={(e) => onChange({ actorId: e.target.value })}
              options={[
                { value: '', label: t('auditLogPage.filters.anyone') },
                ...actors.map((u) => ({ value: u.id, label: u.name || u.email })),
              ]}
              className="max-w-[200px]"
            />
          )}
          <MultiSelectFilter
            label={t('auditLogPage.filters.actionType')}
            options={KNOWN_ACTIONS.map((a) => ({ value: a, label: actionLabel(a), hint: a }))}
            selected={value.actions}
            onChange={(actions) => onChange({ actions })}
            clearLabel={t('auditLogPage.filters.clear')}
          />
          <MultiSelectFilter
            label={t('auditLogPage.filters.resourceType')}
            options={KNOWN_RESOURCE_TYPES.map((r) => ({ value: r, label: resourceLabel(r) }))}
            selected={value.resourceTypes}
            onChange={(resourceTypes) => onChange({ resourceTypes })}
            clearLabel={t('auditLogPage.filters.clear')}
          />
          {auditFiltersActive(value) && (
            <Button variant="ghost" size="sm" icon={<FilterX className="h-3.5 w-3.5" />} onClick={onClear}>
              {t('auditLogPage.filters.clearAll')}
            </Button>
          )}
        </>
      }
      actions={summary}
    />
  )
}
