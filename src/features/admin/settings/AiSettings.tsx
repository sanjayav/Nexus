import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CircleSlash, FileText, Image as ImageIcon, Cpu, Loader2, ServerOff } from 'lucide-react'
import type { AiProviderId, OrgSettingsPatch } from '../../../lib/api/orgSettings'
import { Banner, ChoiceCard, IconTile, notify, SkeletonCard, StateBoundary, StatusPill } from '../../../ui'
import { useOrgSettings } from '../../../lib/queries'
import { errorMessage } from '../../../lib/http/client'
import { aiProviderLabel } from '../../../lib/aiProviderLabel'
import { useUpdateOrgSettings } from '../queries'
import {
  ReadOnlyNote,
  SettingRow,
  SettingsCard,
  SettingsSection,
  Switch,
} from '../../../components/settings/primitives'

type ProviderChoice = 'auto' | AiProviderId

/**
 * AI tab: whether AI drafting is live for this organisation, which provider
 * runs it, and the two controls admins have (on/off, provider). Each control
 * saves at once and is recorded in the audit log.
 */
export default function AiSettings({ canEdit }: { canEdit: boolean }) {
  const { t } = useTranslation()
  const { data, isPending, error, refetch } = useOrgSettings()
  const update = useUpdateOrgSettings()
  const [pending, setPending] = useState<string | null>(null)

  const apply = async (key: string, patch: OrgSettingsPatch, success: string) => {
    setPending(key)
    try {
      await update.mutateAsync(patch)
      notify.success(success, { description: t('settings.ai.audited') })
    } catch (e) {
      notify.error(t('settings.ai.saveFailed'), { description: errorMessage(e) })
    } finally {
      setPending(null)
    }
  }

  return (
    <StateBoundary
      loading={isPending}
      error={error}
      hasData={data !== undefined}
      onRetry={() => void refetch()}
      errorState={{ title: t('settings.ai.loadError') }}
      skeleton={
        <div className="grid gap-4 py-2">
          <SkeletonCard />
        </div>
      }
    >
      {() => {
        if (!data) return null
        const { ai, settings, effective } = data
        const choice: ProviderChoice = settings.ai_provider ?? 'auto'
        const autoProvider: AiProviderId = settings.market === 'cn' ? 'openai_compatible' : 'anthropic'
        const deploymentOff = ai.disabled_reason === 'deployment'
        const live = ai.enabled && ai.configured

        return (
          <div>
            {!canEdit && (
              <div className="mb-2">
                <ReadOnlyNote>{t('settings.ai.readOnly')}</ReadOnlyNote>
              </div>
            )}

            <SettingsSection title={t('settings.ai.status.title')} description={t('settings.ai.status.description')}>
              <div className="surface-paper p-4 sm:p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                  <IconTile icon={live ? Cpu : CircleSlash} size="lg" tone={live ? 'ink' : 'muted'} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="type-h3 text-[var(--text-primary)]">{aiProviderLabel(t, ai)}</span>
                      {!ai.enabled ? (
                        <StatusPill tone="neutral">{t('settings.ai.state.off')}</StatusPill>
                      ) : ai.configured ? (
                        <StatusPill tone="success" dot>
                          {t('settings.ai.state.ready')}
                        </StatusPill>
                      ) : (
                        <StatusPill tone="warning" dot>
                          {t('settings.ai.state.notConfigured')}
                        </StatusPill>
                      )}
                    </div>
                    <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-small sm:grid-cols-[auto_minmax(0,1fr)]">
                      <dt className="text-[var(--text-tertiary)]">{t('settings.ai.fields.provider')}</dt>
                      <dd className="text-[var(--text-secondary)]">{t(`settings.ai.providers.${ai.provider}.name`)}</dd>
                      <dt className="text-[var(--text-tertiary)]">{t('settings.ai.fields.model')}</dt>
                      <dd
                        className={`min-w-0 truncate text-[var(--text-secondary)] ${ai.model ? 'font-mono text-caption leading-5' : 'text-small'}`}
                      >
                        {ai.model ?? t('settings.ai.fields.modelUnset')}
                      </dd>
                      <dt className="text-[var(--text-tertiary)]">{t('settings.ai.fields.reads')}</dt>
                      <dd className="flex flex-wrap gap-3 text-[var(--text-secondary)]">
                        <Capability on={ai.supports.pdf} icon={<FileText />} label={t('settings.ai.fields.pdf')} />
                        <Capability
                          on={ai.supports.images}
                          icon={<ImageIcon />}
                          label={t('settings.ai.fields.images')}
                        />
                      </dd>
                    </dl>
                  </div>
                </div>
              </div>
              <div className="mt-3 space-y-3">
                {deploymentOff && (
                  <Banner tone="warning" icon={<ServerOff />} title={t('settings.ai.deploymentOff.title')}>
                    {t('settings.ai.deploymentOff.body')}
                  </Banner>
                )}
                {!deploymentOff && ai.enabled && !ai.configured && (
                  <Banner
                    tone="warning"
                    icon={<ServerOff />}
                    title={t('settings.ai.notConfigured.title', { provider: aiProviderLabel(t, ai) })}
                  >
                    {t('settings.ai.notConfigured.body')}
                  </Banner>
                )}
              </div>
            </SettingsSection>

            <SettingsSection
              title={t('settings.ai.controls.title')}
              description={t('settings.ai.controls.description')}
            >
              <SettingsCard>
                <SettingRow
                  label={t('settings.ai.enabled.label')}
                  hint={t('settings.ai.enabled.hint')}
                  htmlFor="ai-enabled"
                  control={
                    <span className="inline-flex items-center gap-2">
                      {pending === 'enabled' && (
                        <Loader2 className="h-4 w-4 animate-spin text-[var(--text-tertiary)]" aria-hidden />
                      )}
                      <Switch
                        id="ai-enabled"
                        checked={settings.ai_enabled}
                        disabled={!canEdit || pending !== null || deploymentOff}
                        onChange={(v) =>
                          void apply(
                            'enabled',
                            { ai_enabled: v },
                            v ? t('settings.ai.toast.on') : t('settings.ai.toast.off'),
                          )
                        }
                      />
                    </span>
                  }
                />
                <SettingRow
                  label={t('settings.ai.provider.label')}
                  hint={t('settings.ai.provider.hint')}
                  stack
                  control={
                    <div
                      role="radiogroup"
                      aria-label={t('settings.ai.provider.label')}
                      className="grid gap-2 sm:grid-cols-3"
                    >
                      {(['auto', 'anthropic', 'openai_compatible'] as const).map((p) => {
                        const on = choice === p
                        return (
                          <ChoiceCard
                            key={p}
                            role="radio"
                            checked={on}
                            busy={pending === 'provider' && on}
                            disabled={!canEdit || pending !== null || !settings.ai_enabled}
                            onClick={() =>
                              !on &&
                              void apply(
                                'provider',
                                { ai_provider: p === 'auto' ? null : p },
                                t('settings.ai.toast.provider', {
                                  provider:
                                    p === 'auto'
                                      ? t('settings.ai.providers.auto.name')
                                      : t(`settings.ai.providers.${p}.name`),
                                }),
                              )
                            }
                            label={t(`settings.ai.providers.${p}.name`)}
                            hint={
                              p === 'auto'
                                ? t('settings.ai.providers.auto.body', {
                                    provider: t(`settings.ai.providers.${autoProvider}.name`),
                                  })
                                : t(`settings.ai.providers.${p}.body`)
                            }
                          />
                        )
                      })}
                    </div>
                  }
                />
              </SettingsCard>
              <p className="mt-3 text-caption text-[var(--text-tertiary)]">
                {t('settings.ai.effective', { provider: t(`settings.ai.providers.${effective.ai_provider}.name`) })}
              </p>
            </SettingsSection>
          </div>
        )
      }}
    </StateBoundary>
  )
}

function Capability({ on, icon, label }: { on: boolean; icon: ReactNode; label: string }) {
  const { t } = useTranslation()
  return (
    <span
      className={`inline-flex items-center gap-1.5 [&>svg]:h-3.5 [&>svg]:w-3.5 ${on ? '' : 'text-[var(--text-tertiary)]'}`}
    >
      {icon}
      {on ? label : t('settings.ai.fields.unsupported', { what: label })}
    </span>
  )
}
