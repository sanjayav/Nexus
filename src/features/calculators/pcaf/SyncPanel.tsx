import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, Send } from 'lucide-react'
import { errorMessage } from '../../../lib/http/client'
import { Button, Select, Tooltip, notify } from '../../../ui'
import { Callout } from '../../../components/factors'
import { useFacilities, usePcafSyncToScope3 } from '../queries'
import { usePcafFormat } from './format'

/**
 * Sync to Scope 3: writes the portfolio total as one draft activity-data row
 * (Category 15 — Investments) on the chosen facility, from where it flows to
 * the climate disclosures through the normal review workflow.
 */
export default function SyncPanel({ reportingYear, disabled }: { reportingYear: number; disabled: boolean }) {
  const { t } = useTranslation()
  const { f, tonnes } = usePcafFormat()
  const facilities = useFacilities()
  const sync = usePcafSyncToScope3()
  const [picked, setPicked] = useState('')
  const list = facilities.data ?? []
  const facilityId = picked || list[0]?.id || ''

  const run = () => {
    if (!facilityId) return
    sync.mutate(
      { reportingYear, facilityId },
      {
        onSuccess: (r) => notify.success(t('pcaf.sync.toast', { total: tonnes(r.total_financed_emissions) })),
        onError: (e) => notify.error(t('pcaf.sync.failed'), { description: errorMessage(e) }),
      },
    )
  }

  const button = (
    <Button
      variant="secondary"
      onClick={run}
      loading={sync.isPending}
      disabled={disabled || !facilityId}
      icon={<Send className="w-4 h-4" />}
      className="whitespace-nowrap"
    >
      {t('pcaf.sync.button')}
    </Button>
  )

  return (
    <section className="surface-muted rounded-[var(--radius-xl)] p-5" aria-labelledby="pcaf-sync">
      <div className="flex flex-col lg:flex-row lg:items-end gap-4">
        <div className="min-w-0 flex-1">
          <h2 id="pcaf-sync" className="type-h3 text-[var(--text-primary)]">
            {t('pcaf.sync.title')}
          </h2>
          <p className="text-small text-[var(--text-secondary)] mt-1 max-w-[65ch]">
            {t('pcaf.sync.description', { year: reportingYear })}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <Select
            size="md"
            label={t('pcaf.sync.facility')}
            value={facilityId}
            onChange={(e) => setPicked(e.target.value)}
            disabled={list.length === 0}
            options={
              list.length === 0
                ? [
                    {
                      value: '',
                      label: facilities.isPending ? t('pcaf.sync.loadingFacilities') : t('pcaf.sync.noFacilities'),
                    },
                  ]
                : list.map((x) => ({ value: x.id, label: x.name }))
            }
            className="sm:w-[240px]"
          />
          {disabled ? (
            <Tooltip content={t('pcaf.sync.disabledHint')}>
              <span>{button}</span>
            </Tooltip>
          ) : (
            button
          )}
        </div>
      </div>
      {sync.error != null && (
        <div className="mt-3">
          <Callout tone="danger">{errorMessage(sync.error)}</Callout>
        </div>
      )}
      {sync.data && (
        <p className="mt-3 text-small text-[var(--text-secondary)] inline-flex items-center gap-1.5" role="status">
          <CheckCircle2 className="w-4 h-4 text-[var(--status-success)]" aria-hidden />
          {t('pcaf.sync.success', {
            total: tonnes(sync.data.total_financed_emissions),
            dq: f.number(sync.data.weighted_data_quality, { precision: 2 }),
          })}
        </p>
      )}
    </section>
  )
}
