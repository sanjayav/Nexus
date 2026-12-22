import { useTranslation } from 'react-i18next'
import { AlertTriangle, Lock } from 'lucide-react'
import { Banner, StatusPill } from '../../../../ui'
import {
  FieldError,
  FieldInput,
  FieldSelect,
  SettingRow,
  SettingsCard,
} from '../../../../components/settings/primitives'
import { CROSS_BORDER, type DraftSectionProps, type Residency } from './draft'

interface Props extends DraftSectionProps {
  /** Fixed at provisioning; shown read-only. */
  residency: Residency | null
  icpInvalid: boolean
}

/** Hosting region, ICP filing, MLPS level and cross-border transfer basis. */
export function ComplianceSection({ draft, set, disabled, uid, residency, icpInvalid }: Props) {
  const { t } = useTranslation()
  const mismatch = draft.market === 'cn' && !!residency && residency !== 'cn'
  return (
    <div className="space-y-3">
      {mismatch && (
        <Banner tone="warning" icon={<AlertTriangle />} title={t('market.compliance.mismatchTitle')}>
          {t('market.compliance.mismatchBody')}
        </Banner>
      )}
      <SettingsCard>
        <SettingRow
          label={t('market.fields.residency.label')}
          hint={t('market.fields.residency.hint')}
          control={
            <span
              className="inline-flex flex-wrap items-center gap-2 text-small text-[var(--text-primary)]"
              data-testid="residency-value"
            >
              <Lock className="h-3.5 w-3.5 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
              <span>
                {residency ? t(`market.fields.residency.options.${residency}`) : t('market.fields.residency.unset')}
              </span>
              <StatusPill tone="neutral">{t('market.fields.residency.fixed')}</StatusPill>
            </span>
          }
        />
        <SettingRow
          label={t('market.fields.icp.label')}
          hint={t('market.fields.icp.hint')}
          htmlFor={`${uid}-icp`}
          control={
            <FieldInput
              id={`${uid}-icp`}
              value={draft.icp_number}
              disabled={disabled}
              onChange={(v) => set('icp_number', v)}
              placeholder="京ICP备12345678号-1"
              invalid={icpInvalid}
              aria-describedby={icpInvalid ? `${uid}-icp-err` : undefined}
              className="sm:w-60"
            />
          }
        >
          <FieldError id={`${uid}-icp-err`}>{icpInvalid ? t('market.fields.icp.invalid') : null}</FieldError>
        </SettingRow>
        <SettingRow
          label={t('market.fields.mlps.label')}
          hint={t('market.fields.mlps.hint')}
          htmlFor={`${uid}-mlps`}
          control={
            <FieldSelect
              id={`${uid}-mlps`}
              value={draft.mlps_level}
              disabled={disabled}
              onChange={(v) => set('mlps_level', v)}
              className="sm:w-60"
              options={[
                { value: '', label: t('market.fields.mlps.unset') },
                ...[1, 2, 3, 4, 5].map((l) => ({ value: String(l), label: t(`market.fields.mlps.levels.${l}`) })),
              ]}
            />
          }
        />
        <SettingRow
          label={t('market.fields.crossBorder.label')}
          hint={t('market.fields.crossBorder.hint')}
          htmlFor={`${uid}-xb`}
          stack
          control={
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <FieldSelect
                id={`${uid}-xb`}
                value={draft.cross_border_status}
                disabled={disabled}
                onChange={(v) => set('cross_border_status', v)}
                className="sm:max-w-[420px]"
                options={[
                  { value: '', label: t('market.fields.crossBorder.unset') },
                  ...CROSS_BORDER.map((c) => ({ value: c, label: t(`market.fields.crossBorder.options.${c}`) })),
                ]}
              />
              <CrossBorderPill status={draft.cross_border_status} />
            </div>
          }
        />
      </SettingsCard>
    </div>
  )
}

function CrossBorderPill({ status }: { status: string }) {
  const { t } = useTranslation()
  if (!status)
    return (
      <StatusPill tone="warning" dot>
        {t('market.fields.crossBorder.pill.unset')}
      </StatusPill>
    )
  return (
    <StatusPill tone={status === 'not_assessed' ? 'warning' : 'success'} dot>
      {t(`market.fields.crossBorder.pill.${status}`)}
    </StatusPill>
  )
}
