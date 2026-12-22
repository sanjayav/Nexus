import { useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { AlertCircle, Search } from 'lucide-react'
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import { orgApi, type OrgEntity, type OrgMember } from '../../../lib/api/org'
import { itemLabel } from '../../../lib/itemLabel'
import { itemSectionLabel, itemSubsectionLabel } from '../../../components/value-entry/labels'
import { Button, Input, Select, SkeletonLines } from '../../../ui'
import { uniqueDisclosures } from './model'

const LIMIT = 50

/** Search the framework's disclosures and pick one. */
export function QuestionPicker({
  questions,
  loading,
  selected,
  onSelect,
}: {
  /** null while the questionnaire is unavailable. */
  questions: NexusQuestionnaireItem[] | null
  loading: boolean
  selected: NexusQuestionnaireItem | null
  onSelect: (q: NexusQuestionnaireItem | null) => void
}) {
  const { t, i18n } = useTranslation()
  const [q, setQ] = useState('')
  const unique = useMemo(() => uniqueDisclosures(questions ?? []), [questions])
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase()
    const list = !s
      ? unique
      : unique.filter(
          (x) =>
            x.gri_code.toLowerCase().includes(s) ||
            x.line_item.toLowerCase().includes(s) ||
            itemLabel(x, i18n.language).toLowerCase().includes(s) ||
            x.section.toLowerCase().includes(s) ||
            (x.section_zh ?? '').includes(s),
        )
    return list.slice(0, LIMIT)
  }, [q, unique, i18n.language])

  if (selected) {
    return (
      <div className="rounded-[var(--radius-md)] border border-[var(--color-brand-line)] bg-[var(--color-brand-soft)] p-3">
        <div className="font-mono text-caption font-medium text-[var(--color-brand)]">{selected.gri_code}</div>
        <div className="mt-0.5 text-small font-medium text-[var(--text-primary)]">
          {itemLabel(selected, i18n.language)}
        </div>
        <div className="mt-0.5 text-caption text-[var(--text-tertiary)]">
          {itemSectionLabel(t, selected)} · {itemSubsectionLabel(t, selected)}
        </div>
        <Button variant="link" size="sm" className="mt-2" onClick={() => onSelect(null)}>
          {t('assignments.picker.change')}
        </Button>
      </div>
    )
  }

  if (loading) return <SkeletonLines lines={4} />
  if (questions === null) {
    return <Notice>{t('assignments.picker.unavailable')}</Notice>
  }

  return (
    <div>
      <Input
        size="sm"
        type="search"
        icon={<Search />}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t('assignments.picker.search')}
        aria-label={t('assignments.picker.search')}
        className="mb-2"
      />
      <div
        role="listbox"
        aria-label={t('assignments.drawer.step1')}
        className="max-h-[260px] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-default)]"
      >
        {matches.map((x) => (
          <button
            key={x.id}
            type="button"
            role="option"
            aria-selected={false}
            onClick={() => onSelect(x)}
            className="flex w-full items-baseline gap-2.5 border-b border-[var(--border-subtle)] px-3 py-2 text-left transition-colors duration-micro last:border-b-0 hover:bg-[var(--bg-hover)] focus-visible:bg-[var(--bg-hover)] focus-visible:outline-none"
          >
            <span className="font-mono text-caption text-[var(--text-tertiary)] whitespace-nowrap">{x.gri_code}</span>
            <span className="truncate text-small text-[var(--text-primary)]">{itemLabel(x, i18n.language)}</span>
          </button>
        ))}
        {matches.length === 0 && (
          <div className="p-4 text-center text-small text-[var(--text-tertiary)]">
            {t('assignments.picker.noMatches')}
          </div>
        )}
      </div>
      {unique.length > LIMIT && !q && (
        <p className="mt-1.5 text-caption text-[var(--text-tertiary)]">
          {t('assignments.picker.refine', { count: unique.length })}
        </p>
      )}
    </div>
  )
}

/** Members whose scope covers the entity (its subtree or its parents). */
function membersInScope(entities: OrgEntity[], members: OrgMember[], entityId: string): OrgMember[] {
  const below = new Set(orgApi.descendantIds(entities, entityId))
  const above = new Set(orgApi.pathOf(entities, entityId).map((p) => p.id))
  return members.filter((m) => below.has(m.entityId) || above.has(m.entityId))
}

export function AssigneePicker({
  entityId,
  members,
  entities,
  value,
  onChange,
}: {
  entityId: string
  members: OrgMember[]
  entities: OrgEntity[]
  value: string
  onChange: (memberId: string) => void
}) {
  const { t } = useTranslation()
  const inScope = useMemo(() => membersInScope(entities, members, entityId), [entityId, members, entities])

  if (inScope.length === 0) {
    return (
      <Notice>
        <Trans
          i18nKey="assignments.picker.noMembers"
          components={{ b: <strong className="font-medium text-[var(--text-primary)]" /> }}
        />
      </Notice>
    )
  }
  return (
    <Select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={t('assignments.picker.selectAssignee')}
      options={[
        { value: '', label: t('assignments.picker.selectAssignee') },
        ...inScope.map((m) => ({ value: m.id, label: `${m.name} · ${m.email}` })),
      ]}
    />
  )
}

export function Notice({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'danger' }) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : undefined}
      className={`flex items-start gap-2 rounded-[var(--radius-md)] border p-3 text-small ${
        tone === 'danger'
          ? 'border-[var(--status-danger-line)] bg-[var(--status-danger-soft)] text-[var(--status-danger)]'
          : 'border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
      }`}
    >
      <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  )
}
