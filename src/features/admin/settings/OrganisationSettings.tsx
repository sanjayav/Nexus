import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, CalendarRange, KeyRound, Network, ScrollText, Activity, Users, Plus } from 'lucide-react'
import type { ReportingPeriod } from '../../../lib/api/org'
import { useOrgBrand, useOrgSettings, usePeriods } from '../../../lib/queries'
import { FRAMEWORKS, useFramework } from '../../../lib/frameworks'
import { useFmt } from '../../../lib/fmt'
import { aiProviderLabel } from '../../../lib/aiProviderLabel'
import { ButtonLink, Skeleton, StateBoundary, StatusPill } from '../../../ui'
import type { SettingsTab } from './tabModel'
import { SettingsSection } from '../../../components/settings/primitives'

const PERIOD_TONE: Record<ReportingPeriod['status'], 'neutral' | 'success' | 'warning' | 'brand'> = {
  setup: 'neutral',
  active: 'success',
  locked: 'warning',
  published: 'brand',
  archived: 'neutral',
}

/**
 * Organisation tab: who this organisation is, a one-glance summary of its
 * other settings (each opens its tab), the reporting period in progress and,
 * for admins, the administration shortcuts.
 */
export default function OrganisationSettings({
  canEdit,
  onOpenTab,
}: {
  canEdit: boolean
  onOpenTab: (tab: SettingsTab) => void
}) {
  const { t } = useTranslation()
  const brand = useOrgBrand()
  const { enabled } = useFramework()
  const { data, isPending: settingsLoading } = useOrgSettings()
  const enabledCount = FRAMEWORKS.filter((f) => enabled.includes(f.id)).length

  const summary: Array<{ id: string; label: string; value: ReactNode; tab: SettingsTab }> = [
    {
      id: 'market',
      label: t('settings.org.summary.market'),
      value: data ? t(`market.market.${data.settings.market}.label`) : null,
      tab: 'market',
    },
    {
      id: 'residency',
      label: t('settings.org.summary.residency'),
      value: data
        ? data.settings.data_residency_region
          ? t(`market.fields.residency.options.${data.settings.data_residency_region}`)
          : t('settings.org.summary.notSet')
        : null,
      tab: 'market',
    },
    {
      id: 'ai',
      label: t('settings.org.summary.ai'),
      value: data
        ? !data.ai.enabled
          ? t('settings.ai.state.off')
          : data.ai.configured
            ? aiProviderLabel(t, data.ai)
            : t('settings.ai.state.notConfigured')
        : null,
      tab: 'ai',
    },
    {
      id: 'frameworks',
      label: t('settings.org.summary.frameworks'),
      value: t('settings.org.summary.frameworksValue', { count: enabledCount }),
      tab: 'frameworks',
    },
  ]

  return (
    <div>
      <section aria-label={t('settings.org.heroAria')}>
        <div className="text-caption text-[var(--text-tertiary)]">{t('settings.org.kicker')}</div>
        <h2 className="type-h2 mt-0.5 break-words text-[var(--text-primary)]">{brand.name}</h2>
        {(brand.legal_name || brand.headquarters) && (
          <p className="mt-0.5 text-small text-[var(--text-secondary)]">
            {[brand.legal_name, brand.headquarters].filter(Boolean).join(' · ')}
          </p>
        )}
        <ul className="mt-5 divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
          {summary.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onOpenTab(s.tab)}
                className="group flex min-h-11 w-full items-center justify-between gap-4 py-2.5 text-left text-small transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--border-focus)]"
              >
                <span className="text-[var(--text-secondary)]">{s.label}</span>
                <span className="flex min-w-0 items-center gap-2 font-medium text-[var(--text-primary)]">
                  <span className="truncate">
                    {s.value ?? (settingsLoading ? <Skeleton className="inline-block h-4 w-20 align-middle" /> : '—')}
                  </span>
                  <ArrowRight
                    className="h-3.5 w-3.5 flex-shrink-0 text-[var(--text-quaternary)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--text-secondary)]"
                    aria-hidden
                  />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <SettingsSection title={t('settings.org.period.title')} description={t('settings.org.period.description')}>
        <ActivePeriod canEdit={canEdit} />
      </SettingsSection>

      {canEdit && (
        <SettingsSection title={t('settings.org.admin.title')} description={t('settings.org.admin.description')}>
          <ul className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
            {[
              { to: '/admin/users', icon: Users, key: 'users' },
              { to: '/setup?step=entities', icon: Network, key: 'structure' },
              { to: '/admin/periods', icon: CalendarRange, key: 'periods' },
              { to: '/admin/api-keys', icon: KeyRound, key: 'apiKeys' },
              { to: '/admin/scim', icon: KeyRound, key: 'scim' },
              { to: '/admin/audit', icon: ScrollText, key: 'audit' },
              { to: '/admin/system-status', icon: Activity, key: 'status' },
            ].map(({ to, icon: Icon, key }) => (
              <li key={key}>
                <Link
                  to={to}
                  className="group flex min-h-11 items-center gap-3 py-2.5 text-small transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--border-focus)]"
                >
                  <Icon className="h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
                  <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
                    <span className="font-medium text-[var(--text-primary)]">
                      {t(`settings.org.admin.links.${key}.label`)}
                    </span>
                    <span className="text-[var(--text-tertiary)]">{t(`settings.org.admin.links.${key}.hint`)}</span>
                  </span>
                  <ArrowRight
                    className="h-4 w-4 flex-shrink-0 text-[var(--text-quaternary)] transition-transform group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </Link>
              </li>
            ))}
          </ul>
        </SettingsSection>
      )}
    </div>
  )
}

function ActivePeriod({ canEdit }: { canEdit: boolean }) {
  const { t } = useTranslation()
  const f = useFmt()
  const { active: framework } = useFramework()
  const periods = usePeriods()
  const scoped = (periods.data ?? []).filter((p) => p.framework_id === framework.id)
  const current = scoped.find((p) => p.status === 'active') ?? scoped.find((p) => p.status === 'setup') ?? scoped.at(0)

  return (
    <StateBoundary
      loading={periods.isPending}
      error={periods.error}
      hasData={periods.data !== undefined}
      onRetry={() => void periods.refetch()}
      compact
      empty={!current}
      emptyState={{
        art: 'setup',
        title: t('settings.org.period.emptyTitle'),
        body: t('settings.org.period.emptyBody'),
        cta: canEdit
          ? { label: t('settings.org.period.create'), to: '/admin/periods?new=1', icon: <Plus className="h-4 w-4" /> }
          : undefined,
        framed: true,
      }}
      skeleton={
        <div className="border-y border-[var(--border-subtle)] py-3.5">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="mt-3 h-3 w-64" />
        </div>
      }
    >
      {() =>
        current && (
          <div className="flex flex-col gap-3 border-y border-[var(--border-subtle)] py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-small font-medium text-[var(--text-primary)]">{current.label}</span>
                <StatusPill tone={PERIOD_TONE[current.status]} dot={current.status === 'active'}>
                  {t(`settings.org.period.status.${current.status}`)}
                </StatusPill>
              </div>
              <p className="mt-0.5 text-caption text-[var(--text-tertiary)]">
                {current.start_date && current.end_date
                  ? `${f.date(current.start_date)} – ${f.date(current.end_date)}`
                  : t('settings.org.period.noDates')}
                {current.submission_deadline && (
                  <>
                    {' · '}
                    <span className="whitespace-nowrap">
                      {t('settings.org.period.deadline', { date: f.date(current.submission_deadline) })}
                    </span>
                  </>
                )}
              </p>
            </div>
            <ButtonLink to="/admin/periods" className="self-start sm:self-auto">
              {t('settings.org.period.manage')}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </ButtonLink>
          </div>
        )
      }
    </StateBoundary>
  )
}
