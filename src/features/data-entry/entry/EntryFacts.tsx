import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarClock, Factory, Ruler, Target } from 'lucide-react'
import { localizeUnit } from '../../../calculators/labels'
import { useFmt } from '../../../lib/fmt'
import type { OrgEntity } from '../../../lib/api/org'
import type { NexusQuestionnaireItem, QuestionAssignment } from '../api'

interface Props {
  item: NexusQuestionnaireItem
  assignment: QuestionAssignment | null
  entity: OrgEntity | undefined
  /** Target year shown next to the item's target. */
  targetYear: number
}

/**
 * The question's facts in one quiet row under the title: what unit, which
 * scope, for which entity, by when. Hairline dividers, no boxes; the due date
 * turns red only when the item is overdue.
 */
export default function EntryFacts({ item, assignment, entity, targetYear }: Props) {
  const { t } = useTranslation()
  const f = useFmt()
  const overdue = assignment?.is_overdue === true

  return (
    <dl className="flex flex-wrap items-center gap-y-2 text-small divide-x divide-[var(--border-subtle)] [&>div]:px-4 [&>div:first-child]:pl-0">
      {item.unit && (
        <Fact icon={<Ruler className="h-3.5 w-3.5" aria-hidden />} label={t('dataEntry.entry.unit')}>
          {localizeUnit(t, item.unit)}
        </Fact>
      )}
      {item.scope_split && (
        <Fact label={t('dataEntry.entry.scope')}>
          {t(`dataEntry.scope.${item.scope_split}`, { defaultValue: item.scope_split })}
        </Fact>
      )}
      <Fact label={t('dataEntry.entry.reporting')}>
        {item.reporting_scope === 'jv' ? t('dataEntry.entry.jvParallel') : t('dataEntry.entry.group')}
      </Fact>
      {entity && (
        <Fact icon={<Factory className="h-3.5 w-3.5" aria-hidden />} label={t('dataEntry.page.entity')}>
          {entity.name}
        </Fact>
      )}
      {assignment?.due_date && (
        <Fact
          icon={<CalendarClock className="h-3.5 w-3.5" aria-hidden />}
          label={t('dataEntry.page.due')}
          danger={overdue}
        >
          {overdue
            ? t('dataEntry.page.dueOverdue', { date: f.date(assignment.due_date) })
            : f.date(assignment.due_date)}
        </Fact>
      )}
      {item.target_fy2026 != null && (
        <Fact
          icon={<Target className="h-3.5 w-3.5" aria-hidden />}
          label={t('dataEntry.page.targetFor', { year: targetYear })}
        >
          {f.exact(item.target_fy2026, localizeUnit(t, item.unit))}
        </Fact>
      )}
    </dl>
  )
}

function Fact({
  label,
  icon,
  danger = false,
  children,
}: {
  label: string
  icon?: ReactNode
  danger?: boolean
  children: ReactNode
}) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      {icon && <span className="text-[var(--text-tertiary)]">{icon}</span>}
      <dt className="whitespace-nowrap text-[var(--text-tertiary)]">{label}</dt>
      <dd
        className={`truncate font-medium tabular-nums ${danger ? 'text-[var(--status-danger)]' : 'text-[var(--text-primary)]'}`}
      >
        {children}
      </dd>
    </div>
  )
}
