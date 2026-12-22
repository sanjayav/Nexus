import { AlertTriangle, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useFmt } from '../../../lib/fmt'
import { EmptyState, StatusPill } from '../../../ui'
import type { IxbrlValidationResult } from '../api'

/** Validation report: verdict, document stats, then every error and warning with its line. */
export default function ValidationPanel({
  validation,
  validating,
  onValidate,
}: {
  validation: IxbrlValidationResult | null
  validating: boolean
  onValidate: () => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  if (!validation) {
    return (
      <EmptyState
        framed
        density="compact"
        art="filtered"
        title={t('ixbrl.validation.notRunTitle')}
        body={t('ixbrl.validation.notRunBody')}
        cta={{
          label: validating ? t('ixbrl.validation.running') : t('ixbrl.actions.validate'),
          onClick: onValidate,
          disabled: validating,
        }}
      />
    )
  }
  const issues = [
    ...validation.errors.map((e) => ({ ...e, level: 'error' as const })),
    ...validation.warnings.map((w) => ({ ...w, level: 'warning' as const })),
  ]
  return (
    <div className="table-frame">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--border-subtle)] px-4 py-3">
        {validation.valid ? (
          <StatusPill tone="success">{t('ixbrl.validation.valid')}</StatusPill>
        ) : (
          <StatusPill tone="danger" icon={<XCircle aria-hidden />}>
            {t('ixbrl.validation.failed')}
          </StatusPill>
        )}
        <span className="text-small tabular-nums text-[var(--text-secondary)]">
          {t('ixbrl.validation.stats', {
            facts: f.number(validation.stats.facts),
            contexts: f.number(validation.stats.contexts),
            units: f.number(validation.stats.units),
          })}
          {validation.stats.unknownConcepts > 0 &&
            t('ixbrl.validation.unknownConcepts', { count: validation.stats.unknownConcepts })}
        </span>
      </div>
      {issues.length > 0 ? (
        <ul className="divide-y divide-[var(--border-subtle)]">
          {issues.map((it, i) => (
            <li key={i} className="flex items-start gap-3 px-4 py-3">
              {it.level === 'error' ? (
                <XCircle
                  className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--status-danger)]"
                  aria-label={t('ixbrl.validation.error')}
                />
              ) : (
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--status-warning)]"
                  aria-label={t('ixbrl.validation.warning')}
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="break-words font-mono text-small text-[var(--text-primary)]">{it.message}</p>
                {it.line != null && (
                  <p className="mt-0.5 text-caption tabular-nums text-[var(--text-tertiary)]">
                    {t('ixbrl.validation.line', { line: it.line })}
                  </p>
                )}
              </div>
              <StatusPill tone={it.level === 'error' ? 'danger' : 'warning'} size="sm">
                {it.level === 'error' ? t('ixbrl.validation.error') : t('ixbrl.validation.warning')}
              </StatusPill>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-6 text-small text-[var(--text-secondary)]">{t('ixbrl.validation.noIssues')}</p>
      )}
      <p className="border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-3 text-caption text-[var(--text-tertiary)]">
        {t('ixbrl.validation.footnote')}
      </p>
    </div>
  )
}
