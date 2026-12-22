import { useTranslation } from 'react-i18next'
import { Award, ShieldCheck, User as UserIcon } from 'lucide-react'
import { DetailList, SideSheet } from '../../../ui'
import { itemLabel } from '../../../lib/itemLabel'
import { useFmt } from '../../../lib/fmt'
import type { DisclosureStandard } from '../api'
import { useRoleLabel } from './useRoleLabel'

function Prose({ title, body, empty }: { title: string; body: string | null; empty: string }) {
  return (
    <section>
      <h3 className="type-h3 text-[var(--text-primary)]">{title}</h3>
      {body ? (
        <p className="mt-1.5 max-w-[65ch] text-pretty text-small leading-relaxed text-[var(--text-secondary)]">
          {body}
        </p>
      ) : (
        <p className="mt-1.5 rounded-[var(--radius-md)] border border-[var(--status-warning-line)] bg-[var(--status-warning-soft)] px-3 py-2 text-small text-[var(--status-warning)]">
          {empty}
        </p>
      )}
    </section>
  )
}

function OwnershipChain({ row }: { row: DisclosureStandard }) {
  const { t } = useTranslation()
  const roleLabel = useRoleLabel()
  const steps = [
    { id: 'owner', role: row.data_owner_role, label: t('dataStandard.chain.dataOwner'), Icon: UserIcon },
    { id: 'reviewer', role: row.reviewer_role, label: t('dataStandard.chain.reviewer'), Icon: ShieldCheck },
    { id: 'approver', role: row.approver_role, label: t('dataStandard.chain.approver'), Icon: Award },
  ]
  return (
    <section>
      <h3 className="type-h3 text-[var(--text-primary)]">{t('dataStandard.chain.title')}</h3>
      <ol className="mt-3">
        {steps.map(({ id, role, label, Icon }, i) => (
          <li key={id} className="relative flex items-center gap-3 pb-4 last:pb-0">
            {i < steps.length - 1 && (
              <span className="absolute bottom-0 left-4 top-8 w-px bg-[var(--border-default)]" aria-hidden />
            )}
            <span
              className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full ${role ? 'bg-[var(--color-brand-soft)] text-[var(--color-brand)]' : 'bg-[var(--status-warning-soft)] text-[var(--status-warning)]'}`}
              aria-hidden
            >
              <Icon className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block text-caption text-[var(--text-tertiary)]">{label}</span>
              <span
                className={`block text-small font-medium ${role ? 'text-[var(--text-primary)]' : 'text-[var(--status-warning)]'}`}
              >
                {roleLabel(role)}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-caption text-[var(--text-tertiary)]">{t('dataStandard.chain.note')}</p>
    </section>
  )
}

/** One disclosure's standard: definition, calculation method, cadence and who owns, reviews and approves it. */
export default function StandardSheet({
  row,
  open,
  onClose,
}: {
  row: DisclosureStandard | null
  open: boolean
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  if (!row) return null
  return (
    <SideSheet
      open={open}
      onClose={onClose}
      width={540}
      title={itemLabel(row, i18n.language)}
      description={row.gri_code}
    >
      <div className="space-y-7">
        <DetailList
          items={[
            { id: 'unit', label: t('dataStandard.cols.unit'), value: row.unit ? f.unit(row.unit) : '—', strong: true },
            {
              id: 'cadence',
              label: t('dataStandard.cols.cadence'),
              value: row.cadence ? t(`dataStandard.cadence.${row.cadence}`) : '—',
              strong: true,
            },
          ]}
        />
        <Prose
          title={t('dataStandard.row.canonicalDefinition')}
          body={row.definition}
          empty={t('dataStandard.row.noDefinitionBody')}
        />
        <Prose
          title={t('dataStandard.row.calcMethod')}
          body={row.calc_method}
          empty={t('dataStandard.row.noMethodBody')}
        />
        <OwnershipChain row={row} />
      </div>
    </SideSheet>
  )
}
