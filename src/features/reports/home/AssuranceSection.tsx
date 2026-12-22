import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ShieldCheck } from 'lucide-react'
import { Button, EmptyState, Section, Select, SkeletonTable, StateBoundary, notify } from '../../../ui'
import { usePeriods } from '../../../lib/queries'
import { useAssuranceRequests } from '../queries'
import { errorMessage, yearLabel } from '../present'
import { AssuranceRow, RequestAssuranceSheet } from '../components/AssuranceRequests'

/**
 * Independent assurance per reporting period. Shown to people who manage
 * publishing (the list needs reports.publish; without it the section hides).
 */
export default function AssuranceSection({ defaultPeriodId }: { defaultPeriodId: string | null }) {
  const { t, i18n } = useTranslation()
  const periods = usePeriods()
  const requests = useAssuranceRequests()
  const [chosen, setChosen] = useState<string | null>(null)
  const [open, setOpen] = useState(false)

  if (requests.data === null || (periods.isSuccess && periods.data.length === 0)) return null
  const list = periods.data ?? []
  const periodId = chosen ?? defaultPeriodId ?? (list.length > 0 ? list[0].id : '')
  const period = list.find((p) => p.id === periodId) ?? null
  const rows = (requests.data ?? []).filter((a) => a.period_id === periodId)

  return (
    <Section
      title={t('publishing.assurance.title')}
      description={t('reports.home.assuranceSubtitle')}
      actions={
        <>
          <Select
            size="sm"
            aria-label={t('reports.home.assurancePeriod')}
            value={periodId}
            onChange={(e) => setChosen(e.target.value)}
            className="w-52"
            options={list.map((p) => ({
              value: p.id,
              label: `${yearLabel(p.year, i18n.language)} · ${t(`reports.frameworks.${p.framework_id}`, { defaultValue: p.framework_id.toUpperCase() })}`,
            }))}
          />
          <Button
            size="sm"
            variant="secondary"
            icon={<ShieldCheck className="h-3.5 w-3.5" />}
            onClick={() => setOpen(true)}
            disabled={!period}
          >
            {t('publishing.actions.requestAssurance')}
          </Button>
        </>
      }
    >
      <StateBoundary
        loading={requests.isPending || periods.isPending}
        error={requests.error ?? periods.error}
        hasData={requests.data !== undefined && periods.data !== undefined}
        onRetry={() => {
          void requests.refetch()
          void periods.refetch()
        }}
        errorState={{
          title: t('reports.home.assuranceFailed'),
          body: errorMessage(requests.error ?? periods.error, t),
        }}
        skeleton={<SkeletonTable rows={2} />}
        empty={rows.length === 0}
        emptyState={
          <EmptyState
            framed
            density="compact"
            art="setup"
            title={t('publishing.assurance.emptyTitle')}
            body={t('publishing.assurance.emptyDesc')}
          />
        }
      >
        <ul className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-primary)]">
          {rows.map((a) => (
            <AssuranceRow key={a.id} req={a} />
          ))}
        </ul>
      </StateBoundary>
      {period && (
        <RequestAssuranceSheet
          open={open}
          onOpenChange={setOpen}
          period={period}
          onCreated={() => notify.success(t('publishing.modal.created'))}
        />
      )}
    </Section>
  )
}
