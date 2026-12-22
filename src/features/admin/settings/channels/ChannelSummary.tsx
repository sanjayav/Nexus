import { useTranslation } from 'react-i18next'
import { KeyRound, Loader2, ShieldOff } from 'lucide-react'
import { StatusPill } from '../../../../ui'
import { useFmt } from '../../../../lib/fmt'
import type { OrgWebhook } from '../../api'
import { groupsOf } from './model'

interface Props {
  row: OrgWebhook
  testing: boolean
  /** Error from a test request that never reached the platform. */
  requestError: string | null
}

/** Endpoint, signing, kinds and last test of a connected channel. */
export function ChannelSummary({ row, testing, requestError }: Props) {
  const { t } = useTranslation()
  const f = useFmt()

  const kinds = row.kinds ?? []
  const groups = groupsOf(kinds)
  const kindsLabel =
    kinds.length === 0
      ? t('notifyChannels.kinds.all')
      : groups.length
        ? groups.map((g) => t(`notifyChannels.kinds.groups.${g}`)).join(t('notifyChannels.kinds.separator'))
        : t('notifyChannels.kinds.custom', { count: kinds.length })

  const result = requestError
    ? { ok: false, error: requestError }
    : row.last_test_at
      ? { ok: !!row.last_test_ok, error: row.last_test_error ?? undefined }
      : null

  const signing = row.has_secret
    ? t('notifyChannels.signing.on')
    : row.channel === 'wecom'
      ? t('notifyChannels.signing.notSupported')
      : t('notifyChannels.signing.off')

  return (
    <dl className="mt-2 grid gap-x-6 gap-y-1.5 text-small sm:grid-cols-[auto_minmax(0,1fr)]">
      <dt className="text-[var(--text-tertiary)]">{t('notifyChannels.fields.endpoint')}</dt>
      <dd className="min-w-0 truncate font-mono text-caption leading-5 text-[var(--text-secondary)]">
        {row.webhook_hint ?? '—'}
      </dd>

      <dt className="text-[var(--text-tertiary)]">{t('notifyChannels.fields.signing')}</dt>
      <dd className="flex items-center gap-1.5 text-[var(--text-secondary)]">
        {row.has_secret ? (
          <KeyRound className="h-3.5 w-3.5 text-[var(--status-success)]" aria-hidden />
        ) : (
          <ShieldOff className="h-3.5 w-3.5 text-[var(--text-tertiary)]" aria-hidden />
        )}
        {signing}
      </dd>

      <dt className="text-[var(--text-tertiary)]">{t('notifyChannels.fields.kinds')}</dt>
      <dd className="text-[var(--text-secondary)]">{kindsLabel}</dd>

      <dt className="text-[var(--text-tertiary)]">{t('notifyChannels.fields.lastTest')}</dt>
      <dd className="min-w-0 text-[var(--text-secondary)]" aria-live="polite">
        {testing ? (
          <span className="inline-flex items-center gap-1.5">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            {t('notifyChannels.test.sending')}
          </span>
        ) : result ? (
          <span className="flex flex-wrap items-center gap-2">
            <StatusPill tone={result.ok ? 'success' : 'danger'} size="sm">
              {result.ok ? t('notifyChannels.test.ok') : t('notifyChannels.test.failed')}
            </StatusPill>
            {row.last_test_at && !requestError && (
              <span className="whitespace-nowrap text-caption text-[var(--text-tertiary)]">
                {f.relative(row.last_test_at)}
              </span>
            )}
            {!result.ok && result.error && (
              <span className="block w-full break-words text-caption text-[var(--status-danger)]">{result.error}</span>
            )}
          </span>
        ) : (
          <span className="text-[var(--text-tertiary)]">{t('notifyChannels.test.never')}</span>
        )}
      </dd>
    </dl>
  )
}
