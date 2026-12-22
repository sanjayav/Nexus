import { useTranslation } from 'react-i18next'
import { useFmt } from '../../../../lib/fmt'
import type { ConnectorConnectionRow } from '../../api'

/** Where the connection points and when it was set up — reference facts, no actions. */
export default function ConnectionFacts({ connection: c }: { connection: ConnectorConnectionRow }) {
  const { t } = useTranslation()
  const f = useFmt()
  const facts: Array<{ key: string; label: string; value: string | null; mono?: boolean }> = [
    { key: 'account', label: t('connectorDetail.fields.account'), value: c.instance_url ?? c.account_id, mono: true },
    { key: 'base', label: t('connectorDetail.fields.baseUrl'), value: c.base_url, mono: true },
    { key: 'auth', label: t('connectorDetail.fields.auth'), value: t(`connectorDetail.authTypes.${c.auth_type}`) },
    {
      key: 'scopes',
      label: t('connectorDetail.fields.scopes'),
      value: c.scopes.length > 0 ? c.scopes.join(' ') : null,
      mono: true,
    },
    {
      key: 'created',
      label: t('connectorDetail.fields.connectedOn'),
      value: f.date(c.created_at, { style: 'medium' }),
    },
    {
      key: 'test',
      label: t('connectorDetail.fields.lastTest'),
      value: c.last_test_at
        ? `${f.dateTime(c.last_test_at)} · ${c.last_test_result?.ok === false ? t('connectorDetail.fields.testFailed') : t('connectorDetail.fields.testOk')}`
        : null,
    },
  ]
  return (
    <dl className="grid gap-x-8 sm:grid-cols-2">
      {facts.map((x) => (
        <div
          key={x.key}
          className="flex min-w-0 items-baseline justify-between gap-4 border-b border-[var(--border-subtle)] py-3"
        >
          <dt className="whitespace-nowrap text-small text-[var(--text-secondary)]">{x.label}</dt>
          <dd
            className={`min-w-0 truncate text-right text-small text-[var(--text-primary)] ${x.mono ? 'font-mono text-caption' : ''}`}
            title={x.value ?? undefined}
          >
            {x.value ?? <span className="text-[var(--text-quaternary)]">—</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}
