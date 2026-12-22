import { useId, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { History } from 'lucide-react'
import { notify, SkeletonCard, StateBoundary, StatusPill } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import { errorMessage } from '../../../lib/http/client'
import { useOrgSettings } from '../../../lib/queries'
import { ReadOnlyNote, SaveBar, SettingsSection } from '../../../components/settings/primitives'
import { useUpdateOrgSettings } from '../queries'
import { asResidency, diff, toDraft, toPatch, validate, type Draft } from './market/draft'
import { MarketChoice } from './market/MarketChoice'
import { ComplianceSection } from './market/ComplianceSection'
import { LocaleSection } from './market/LocaleSection'

/**
 * Market & compliance: which edition the organisation runs (global / China
 * mainland), its filings and its reporting calendar. Edits stay local until
 * the save bar commits them as one audited PUT.
 */
export default function MarketSettings({ canEdit }: { canEdit: boolean }) {
  const { t } = useTranslation()
  const f = useFmt()
  const uid = useId()
  const query = useOrgSettings()
  const update = useUpdateOrgSettings()
  /** null = follow the server copy; set once the user edits something. */
  const [edits, setEdits] = useState<Draft | null>(null)

  const data = query.data
  const stored = useMemo(() => (data ? toPatch(toDraft(data.settings)) : null), [data])
  const draft = edits ?? (data ? toDraft(data.settings) : null)
  const changes = useMemo(() => (draft && stored ? diff(toPatch(draft), stored) : {}), [draft, stored])
  const changeCount = Object.keys(changes).length
  const { icpInvalid, fyInvalid } = draft ? validate(draft) : { icpInvalid: false, fyInvalid: false }
  const valid = !icpInvalid && !fyInvalid
  const disabled = !canEdit || update.isPending

  const edit = (next: (d: Draft) => Draft) => {
    if (draft) setEdits(next(draft))
  }
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => edit((d) => ({ ...d, [key]: value }))

  const onSave = async () => {
    if (!changeCount || !valid) return
    try {
      const res = await update.mutateAsync(changes)
      setEdits(null)
      const n = Object.keys(res.changes ?? changes).length
      notify.success(t('market.toast.saved', { count: n }), { description: t('market.toast.audited') })
    } catch (e) {
      notify.error(t('market.toast.failed'), { description: errorMessage(e) })
    }
  }

  return (
    <StateBoundary
      loading={query.isPending}
      error={query.error}
      hasData={!!data}
      onRetry={() => void query.refetch()}
      errorState={{ title: t('market.loadError') }}
      skeleton={
        <div className="grid gap-4 py-2">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      }
    >
      {() =>
        draft &&
        data && (
          <div>
            {!canEdit && (
              <div className="mb-2">
                <ReadOnlyNote>{t('market.readOnly')}</ReadOnlyNote>
              </div>
            )}

            <SettingsSection
              title={t('market.market.title')}
              description={t('market.market.description')}
              aside={!data.stored ? <StatusPill tone="neutral">{t('market.notSaved')}</StatusPill> : undefined}
            >
              <MarketChoice draft={draft} set={set} disabled={disabled} uid={uid} />
            </SettingsSection>

            <SettingsSection title={t('market.compliance.title')} description={t('market.compliance.description')}>
              <ComplianceSection
                draft={draft}
                set={set}
                disabled={disabled}
                uid={uid}
                residency={asResidency(data.settings.data_residency_region)}
                icpInvalid={icpInvalid}
              />
            </SettingsSection>

            <SettingsSection title={t('market.locale.title')} description={t('market.locale.description')}>
              <LocaleSection
                draft={draft}
                set={set}
                disabled={disabled}
                uid={uid}
                fyInvalid={fyInvalid}
                setYearEnd={(fy_month, fy_day) => edit((d) => ({ ...d, fy_month, fy_day }))}
              />
            </SettingsSection>

            <footer className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-5 text-caption text-[var(--text-tertiary)] sm:flex-row sm:items-center sm:justify-between">
              <span className="inline-flex items-center gap-1.5">
                <History className="h-3.5 w-3.5" aria-hidden />
                {data.settings.updated_at
                  ? t('market.audit.lastSaved', { when: f.dateTime(data.settings.updated_at) })
                  : t('market.audit.never')}
                {' · '}
                {t('market.audit.note')}
              </span>
              <Link
                to="/admin/audit"
                className="font-medium text-[var(--text-primary)] underline-offset-2 hover:underline"
              >
                {t('market.audit.view')}
              </Link>
            </footer>

            <SaveBar
              dirty={changeCount > 0 && canEdit}
              saving={update.isPending}
              canSave={valid}
              onSave={() => void onSave()}
              onDiscard={() => setEdits(null)}
              message={!valid ? t('market.saveBlocked') : t('market.unsaved', { count: changeCount })}
            />
          </div>
        )
      }
    </StateBoundary>
  )
}
