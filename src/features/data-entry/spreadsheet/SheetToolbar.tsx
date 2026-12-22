import { useTranslation } from 'react-i18next'
import { Search } from 'lucide-react'
import { Input, Select } from '../../../ui'
import { getActiveFrameworks } from '../../../lib/frameworks'
import type { OrgEntity } from '../../../lib/api/org'
import type { AssignmentStatus } from '../api'
import { STATUS_ORDER, type SheetFilters } from './model'

interface Props {
  filters: SheetFilters
  onChange: (next: SheetFilters) => void
  entities: readonly OrgEntity[]
}

/** Search on the left, then framework / entity / status filters. */
export default function SheetToolbar({ filters, onChange, entities }: Props) {
  const { t } = useTranslation()
  const set = (patch: Partial<SheetFilters>) => {
    onChange({ ...filters, ...patch })
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="w-full sm:w-[280px]">
        <Input
          size="sm"
          type="search"
          icon={<Search className="h-3.5 w-3.5" aria-hidden />}
          placeholder={t('dataEntry.sheet.search')}
          aria-label={t('dataEntry.sheet.search')}
          value={filters.search}
          onChange={(e) => {
            set({ search: e.target.value })
          }}
        />
      </div>
      <Select
        size="sm"
        aria-label={t('dataEntry.sheet.frameworkFilter')}
        value={filters.framework}
        onChange={(e) => {
          set({ framework: e.target.value })
        }}
        options={[
          { value: 'all', label: t('dataEntry.sheet.allFrameworks') },
          ...getActiveFrameworks().map((f) => ({ value: f.id, label: f.code })),
        ]}
      />
      {entities.length > 1 && (
        <Select
          size="sm"
          aria-label={t('dataEntry.sheet.entityFilter')}
          value={filters.entity}
          onChange={(e) => {
            set({ entity: e.target.value })
          }}
          options={[
            { value: 'all', label: t('dataEntry.sheet.allEntities') },
            ...entities.map((e) => ({ value: e.id, label: e.name })),
          ]}
        />
      )}
      <Select
        size="sm"
        aria-label={t('dataEntry.sheet.statusFilter')}
        value={filters.status}
        onChange={(e) => {
          set({ status: e.target.value as 'all' | AssignmentStatus })
        }}
        options={[
          { value: 'all', label: t('dataEntry.sheet.allStatuses') },
          ...STATUS_ORDER.map((s) => ({ value: s, label: t(`workflowStatus.status.${s}`) })),
        ]}
      />
    </div>
  )
}
